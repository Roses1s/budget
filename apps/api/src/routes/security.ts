/**
 * Эндпоинты безопасности:
 * - 4-значный код-пароль (PIN, Argon2id-хэш, 5 попыток -> сброс текущей сессии);
 * - WebAuthn / Passkeys (Face ID, Touch ID, отпечаток Android) для беспарольного входа
 *   на `/login` и быстрой разблокировки экрана App Lock.
 */
import {
  removePinSchema,
  renamePasskeySchema,
  setPinSchema,
  verifyPinSchema,
  type PasskeyDto,
} from '@budget/shared';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type AuthenticatorTransport,
  type RegistrationResponseJSON,
} from '@simplewebauthn/server';
import { and, desc, eq, ne } from 'drizzle-orm';
import { type FastifyInstance } from 'fastify';
import { z } from 'zod';
import { type AppDb } from '../db/index.js';
import { sessions, users, webauthnCredentials, type WebAuthnCredentialRow } from '../db/schema.js';
import { type AppEnv } from '../env.js';
import { generateId, hashPassword, verifyPassword } from '../lib/crypto.js';
import { HttpError } from '../lib/errors.js';
import { LoginRateLimiter } from '../lib/rate-limit.js';
import {
  clearSessionCookie,
  createRequireAuth,
  createSession,
  setSessionCookie,
} from '../plugins/auth.js';
import { getUserPasskeyCount, toPartnerDto, toUserDto } from '../services/users.js';

export interface SecurityRoutesDeps {
  db: AppDb;
  env: AppEnv;
  loginRateLimiter: LoginRateLimiter;
  now?: () => number;
}

const RP_NAME = 'Таня и Ваня';
const CHALLENGE_TTL_MS = 5 * 60 * 1000;
const MAX_CHALLENGES = 200;
const MAX_PIN_ATTEMPTS = 5;

interface StoredChallenge {
  challenge: string;
  kind: 'register' | 'login' | 'unlock';
  userId: string | null;
  expiresAt: number;
}

const passkeyIdParamSchema = z.object({
  id: z.string().min(1).max(80),
});

const verifyRegisterBodySchema = z.object({
  challengeId: z.string().min(1).max(120),
  response: z.unknown(),
  deviceName: z.string().trim().max(60).optional(),
});

const verifyAuthBodySchema = z.object({
  challengeId: z.string().min(1).max(120),
  response: z.unknown(),
});

function inferDeviceName(userAgent: string): string {
  const ua = userAgent || '';
  const browser = /Edg\//i.test(ua)
    ? 'Edge'
    : /YaBrowser/i.test(ua)
      ? 'Яндекс'
      : /Firefox|FxiOS/i.test(ua)
        ? 'Firefox'
        : /SamsungBrowser/i.test(ua)
          ? 'Samsung Internet'
          : /Chrome|CriOS/i.test(ua)
            ? 'Chrome'
            : /Safari/i.test(ua)
              ? 'Safari'
              : 'Браузер';

  const os = /iPhone/i.test(ua)
    ? 'iPhone'
    : /iPad/i.test(ua)
      ? 'iPad'
      : /Android/i.test(ua)
        ? 'Android'
        : /Macintosh|Mac OS/i.test(ua)
          ? 'Mac'
          : /Windows/i.test(ua)
            ? 'Windows'
            : /Linux/i.test(ua)
              ? 'Linux'
              : 'Устройство';

  return `${os} · ${browser}`;
}

function parseTransports(raw: string): AuthenticatorTransport[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is AuthenticatorTransport => typeof item === 'string');
  } catch {
    return [];
  }
}

function toPasskeyDto(row: WebAuthnCredentialRow): PasskeyDto {
  return {
    id: row.id,
    deviceName: row.deviceName,
    deviceType: row.deviceType,
    backedUp: row.backedUp,
    createdAt: row.createdAt,
    lastUsedAt: row.lastUsedAt,
  };
}

function resolveWebAuthnConfig(
  env: AppEnv,
  requestOrigin?: string,
): {
  rpID: string;
  expectedOrigin: string[];
} {
  const configured = new URL(env.APP_ORIGIN);
  const rpID = configured.hostname;
  const origins = new Set<string>([configured.origin]);

  if (env.NODE_ENV !== 'production') {
    origins.add('http://localhost:5173');
    origins.add('http://127.0.0.1:5173');
    origins.add('http://localhost:3000');
    origins.add('http://127.0.0.1:3000');
    if (requestOrigin) {
      try {
        const parsed = new URL(requestOrigin);
        if (parsed.hostname === rpID || parsed.hostname === 'localhost') {
          origins.add(parsed.origin);
        }
      } catch {
        // ignore invalid origin header
      }
    }
  }

  return { rpID, expectedOrigin: [...origins] };
}

function getPartner(db: AppDb, userId: string) {
  const row = db.select().from(users).where(ne(users.id, userId)).get();
  return row ? toPartnerDto(row) : null;
}

export function registerSecurityRoutes(app: FastifyInstance, deps: SecurityRoutesDeps): void {
  const { db, env, loginRateLimiter } = deps;
  const now = deps.now ?? (() => Date.now());
  const requireAuth = createRequireAuth(db, env, now);

  const passwordCheckLimiter = new LoginRateLimiter({
    maxAttempts: 5,
    windowMs: 15 * 60 * 1000,
    now,
  });

  // One-time WebAuthn challenge store & per-session PIN failure counter
  const challenges = new Map<string, StoredChallenge>();
  const pinFailedAttempts = new Map<string, number>();

  function pruneChallenges(ts: number): void {
    for (const [key, item] of challenges.entries()) {
      if (item.expiresAt <= ts) {
        challenges.delete(key);
      }
    }
    if (challenges.size > MAX_CHALLENGES) {
      const overflow = challenges.size - MAX_CHALLENGES;
      let removed = 0;
      for (const key of challenges.keys()) {
        challenges.delete(key);
        removed += 1;
        if (removed >= overflow) break;
      }
    }
  }

  function storeChallenge(
    kind: StoredChallenge['kind'],
    challenge: string,
    userId: string | null,
  ): string {
    const ts = now();
    pruneChallenges(ts);
    const id = generateId('chl');
    challenges.set(id, {
      challenge,
      kind,
      userId,
      expiresAt: ts + CHALLENGE_TTL_MS,
    });
    return id;
  }

  function consumeChallenge(
    challengeId: string,
    expectedKind: StoredChallenge['kind'],
    expectedUserId: string | null,
  ): StoredChallenge {
    const ts = now();
    const item = challenges.get(challengeId);
    // Always delete on read so a challenge can never be replayed
    challenges.delete(challengeId);
    if (!item || item.expiresAt <= ts || item.kind !== expectedKind) {
      throw new HttpError(400, 'Сессия биометрии истекла — попробуйте ещё раз');
    }
    if (expectedUserId !== null && item.userId !== expectedUserId) {
      throw new HttpError(403, 'Недействительный запрос биометрии');
    }
    return item;
  }

  // ==================== 4-DIGIT PIN CODE ====================

  app.post('/api/auth/pin', { preHandler: [requireAuth] }, async (request, reply) => {
    const input = setPinSchema.parse(request.body);
    const rateKey = `pin-set:${request.currentUser.id}`;
    const rateStatus = passwordCheckLimiter.check(rateKey);
    if (!rateStatus.allowed) {
      reply.header('Retry-After', String(rateStatus.retryAfterSeconds));
      throw new HttpError(429, 'Слишком много попыток проверки пароля. Подождите 15 минут.');
    }

    const ok = await verifyPassword(request.currentUser.passwordHash, input.currentPassword);
    if (!ok) {
      passwordCheckLimiter.recordAttempt(rateKey);
      throw new HttpError(401, 'Текущий пароль указан неверно');
    }
    passwordCheckLimiter.reset(rateKey);

    const pinHash = await hashPassword(input.pin);
    const ts = now();
    db.update(users)
      .set({ pinHash, updatedAt: ts })
      .where(eq(users.id, request.currentUser.id))
      .run();

    pinFailedAttempts.delete(request.sessionId);

    const updated = db.select().from(users).where(eq(users.id, request.currentUser.id)).get()!;
    return { user: toUserDto(updated, getUserPasskeyCount(db, updated.id)) };
  });

  app.delete('/api/auth/pin', { preHandler: [requireAuth] }, async (request, reply) => {
    const input = removePinSchema.parse(request.body);
    const rateKey = `pin-del:${request.currentUser.id}`;
    const rateStatus = passwordCheckLimiter.check(rateKey);
    if (!rateStatus.allowed) {
      reply.header('Retry-After', String(rateStatus.retryAfterSeconds));
      throw new HttpError(429, 'Слишком много попыток проверки пароля. Подождите 15 минут.');
    }

    const ok = await verifyPassword(request.currentUser.passwordHash, input.currentPassword);
    if (!ok) {
      passwordCheckLimiter.recordAttempt(rateKey);
      throw new HttpError(401, 'Текущий пароль указан неверно');
    }
    passwordCheckLimiter.reset(rateKey);

    const ts = now();
    db.update(users)
      .set({ pinHash: null, updatedAt: ts })
      .where(eq(users.id, request.currentUser.id))
      .run();

    pinFailedAttempts.delete(request.sessionId);

    const updated = db.select().from(users).where(eq(users.id, request.currentUser.id)).get()!;
    return { user: toUserDto(updated, getUserPasskeyCount(db, updated.id)) };
  });

  app.post('/api/auth/pin/verify', { preHandler: [requireAuth] }, async (request, reply) => {
    const input = verifyPinSchema.parse(request.body);
    const user = request.currentUser;
    if (!user.pinHash) {
      throw new HttpError(400, 'Код-пароль не установлен');
    }

    const ok = await verifyPassword(user.pinHash, input.pin);
    if (ok) {
      pinFailedAttempts.delete(request.sessionId);
      return { ok: true as const };
    }

    const attempts = (pinFailedAttempts.get(request.sessionId) ?? 0) + 1;
    if (attempts >= MAX_PIN_ATTEMPTS) {
      // Security lockout: invalidate current session so user must re-authenticate with full password or passkey
      pinFailedAttempts.delete(request.sessionId);
      db.delete(sessions).where(eq(sessions.id, request.sessionId)).run();
      clearSessionCookie(reply, env);
      return reply.code(401).send({
        error: 'Слишком много неверных попыток. Войдите по паролю или биометрии.',
        code: 'PIN_LOCKOUT',
        remainingAttempts: 0,
      });
    }

    pinFailedAttempts.set(request.sessionId, attempts);
    const remainingAttempts = MAX_PIN_ATTEMPTS - attempts;
    return reply.code(401).send({
      error: `Неверный код-пароль (осталось попыток: ${remainingAttempts})`,
      code: 'INVALID_PIN',
      remainingAttempts,
    });
  });

  // ==================== PASSKEYS (WebAuthn: Face ID / Fingerprint) ====================

  app.get('/api/auth/passkeys', { preHandler: [requireAuth] }, async (request) => {
    const rows = db
      .select()
      .from(webauthnCredentials)
      .where(eq(webauthnCredentials.userId, request.currentUser.id))
      .orderBy(desc(webauthnCredentials.lastUsedAt))
      .all();
    return { passkeys: rows.map(toPasskeyDto) };
  });

  app.patch('/api/auth/passkeys/:id', { preHandler: [requireAuth] }, async (request) => {
    const { id } = passkeyIdParamSchema.parse(request.params);
    const input = renamePasskeySchema.parse(request.body);

    const existing = db
      .select()
      .from(webauthnCredentials)
      .where(
        and(eq(webauthnCredentials.id, id), eq(webauthnCredentials.userId, request.currentUser.id)),
      )
      .get();
    if (!existing) {
      throw new HttpError(404, 'Ключ не найден');
    }

    db.update(webauthnCredentials)
      .set({ deviceName: input.deviceName })
      .where(eq(webauthnCredentials.id, id))
      .run();

    const updated = db
      .select()
      .from(webauthnCredentials)
      .where(eq(webauthnCredentials.id, id))
      .get()!;
    return { passkey: toPasskeyDto(updated) };
  });

  app.delete('/api/auth/passkeys/:id', { preHandler: [requireAuth] }, async (request) => {
    const { id } = passkeyIdParamSchema.parse(request.params);
    const existing = db
      .select()
      .from(webauthnCredentials)
      .where(
        and(eq(webauthnCredentials.id, id), eq(webauthnCredentials.userId, request.currentUser.id)),
      )
      .get();
    if (!existing) {
      throw new HttpError(404, 'Ключ не найден');
    }

    db.delete(webauthnCredentials).where(eq(webauthnCredentials.id, id)).run();
    return {
      ok: true as const,
      user: toUserDto(request.currentUser, getUserPasskeyCount(db, request.currentUser.id)),
    };
  });

  app.post(
    '/api/auth/passkeys/register/options',
    { preHandler: [requireAuth] },
    async (request) => {
      const user = request.currentUser;
      const { rpID } = resolveWebAuthnConfig(env, request.headers.origin);

      const existing = db
        .select()
        .from(webauthnCredentials)
        .where(eq(webauthnCredentials.userId, user.id))
        .all();

      const options = await generateRegistrationOptions({
        rpName: RP_NAME,
        rpID,
        userID: new Uint8Array(Buffer.from(user.id, 'utf8')),
        userName: user.email,
        userDisplayName: user.name,
        attestationType: 'none',
        excludeCredentials: existing.map((cred) => ({
          id: cred.credentialId,
          transports: parseTransports(cred.transports),
        })),
        authenticatorSelection: {
          residentKey: 'preferred',
          userVerification: 'required',
        },
      });

      const challengeId = storeChallenge('register', options.challenge, user.id);
      return { challengeId, options };
    },
  );

  app.post('/api/auth/passkeys/register/verify', { preHandler: [requireAuth] }, async (request) => {
    const body = verifyRegisterBodySchema.parse(request.body);
    const user = request.currentUser;
    const stored = consumeChallenge(body.challengeId, 'register', user.id);
    const { rpID, expectedOrigin } = resolveWebAuthnConfig(env, request.headers.origin);

    let verification;
    try {
      verification = await verifyRegistrationResponse({
        response: body.response as RegistrationResponseJSON,
        expectedChallenge: stored.challenge,
        expectedOrigin,
        expectedRPID: rpID,
        requireUserVerification: true,
      });
    } catch {
      throw new HttpError(400, 'Не удалось подтвердить биометрию — попробуйте ещё раз');
    }

    if (!verification.verified || !verification.registrationInfo) {
      throw new HttpError(400, 'Биометрия не подтверждена');
    }

    const { credential, credentialDeviceType, credentialBackedUp } = verification.registrationInfo;
    const ts = now();
    const userAgent =
      typeof request.headers['user-agent'] === 'string' ? request.headers['user-agent'] : '';
    const deviceName = body.deviceName?.trim() || inferDeviceName(userAgent);
    const id = generateId('pk');

    const duplicate = db
      .select()
      .from(webauthnCredentials)
      .where(eq(webauthnCredentials.credentialId, credential.id))
      .get();
    if (duplicate) {
      throw new HttpError(409, 'Этот ключ уже привязан к аккаунту');
    }

    db.insert(webauthnCredentials)
      .values({
        id,
        userId: user.id,
        credentialId: credential.id,
        publicKey: Buffer.from(credential.publicKey).toString('base64'),
        counter: credential.counter,
        transports: JSON.stringify(credential.transports ?? []),
        deviceType: credentialDeviceType,
        backedUp: credentialBackedUp,
        deviceName,
        createdAt: ts,
        lastUsedAt: ts,
      })
      .run();

    const created = db
      .select()
      .from(webauthnCredentials)
      .where(eq(webauthnCredentials.id, id))
      .get()!;

    return {
      passkey: toPasskeyDto(created),
      user: toUserDto(user, getUserPasskeyCount(db, user.id)),
    };
  });

  app.post('/api/auth/passkeys/login/options', async (request, reply) => {
    const ipKey = `ip:${request.ip || 'unknown'}`;
    const ipStatus = loginRateLimiter.check(ipKey);
    if (!ipStatus.allowed) {
      reply.header('Retry-After', String(ipStatus.retryAfterSeconds));
      throw new HttpError(429, 'Слишком много попыток входа. Попробуйте позже.');
    }

    const { rpID } = resolveWebAuthnConfig(env, request.headers.origin);
    const options = await generateAuthenticationOptions({
      rpID,
      userVerification: 'required',
    });

    const challengeId = storeChallenge('login', options.challenge, null);
    return { challengeId, options };
  });

  app.post('/api/auth/passkeys/login/verify', async (request, reply) => {
    const ipKey = `ip:${request.ip || 'unknown'}`;
    const ipStatus = loginRateLimiter.check(ipKey);
    if (!ipStatus.allowed) {
      reply.header('Retry-After', String(ipStatus.retryAfterSeconds));
      throw new HttpError(429, 'Слишком много попыток входа. Попробуйте позже.');
    }

    const body = verifyAuthBodySchema.parse(request.body);
    const stored = consumeChallenge(body.challengeId, 'login', null);
    const authResponse = body.response as AuthenticationResponseJSON;
    if (!authResponse || typeof authResponse.id !== 'string') {
      loginRateLimiter.recordAttempt(ipKey);
      throw new HttpError(400, 'Некорректный ответ биометрии');
    }

    const credRow = db
      .select()
      .from(webauthnCredentials)
      .where(eq(webauthnCredentials.credentialId, authResponse.id))
      .get();
    if (!credRow) {
      loginRateLimiter.recordAttempt(ipKey);
      throw new HttpError(401, 'Ключ не найден. Войдите по почте и паролю и привяжите биометрию.');
    }

    const user = db.select().from(users).where(eq(users.id, credRow.userId)).get();
    if (!user) {
      loginRateLimiter.recordAttempt(ipKey);
      throw new HttpError(401, 'Пользователь не найден');
    }

    const { rpID, expectedOrigin } = resolveWebAuthnConfig(env, request.headers.origin);
    let verification;
    try {
      verification = await verifyAuthenticationResponse({
        response: authResponse,
        expectedChallenge: stored.challenge,
        expectedOrigin,
        expectedRPID: rpID,
        credential: {
          id: credRow.credentialId,
          publicKey: new Uint8Array(Buffer.from(credRow.publicKey, 'base64')),
          counter: credRow.counter,
          transports: parseTransports(credRow.transports),
        },
        requireUserVerification: true,
      });
    } catch {
      loginRateLimiter.recordAttempt(ipKey);
      throw new HttpError(401, 'Не удалось подтвердить биометрию');
    }

    if (!verification.verified) {
      loginRateLimiter.recordAttempt(ipKey);
      throw new HttpError(401, 'Не удалось подтвердить биометрию');
    }

    const ts = now();
    db.update(webauthnCredentials)
      .set({
        counter: verification.authenticationInfo.newCounter,
        lastUsedAt: ts,
      })
      .where(eq(webauthnCredentials.id, credRow.id))
      .run();

    loginRateLimiter.reset(ipKey);

    const userAgent =
      typeof request.headers['user-agent'] === 'string' ? request.headers['user-agent'] : '';
    const session = createSession(db, user.id, userAgent, env.SESSION_TTL_DAYS, ts);
    setSessionCookie(reply, session.token, env);

    return {
      user: toUserDto(user, getUserPasskeyCount(db, user.id)),
      partner: getPartner(db, user.id),
    };
  });

  app.post('/api/auth/passkeys/unlock/options', { preHandler: [requireAuth] }, async (request) => {
    const user = request.currentUser;
    const creds = db
      .select()
      .from(webauthnCredentials)
      .where(eq(webauthnCredentials.userId, user.id))
      .all();

    if (creds.length === 0) {
      throw new HttpError(400, 'Биометрия ещё не привязана');
    }

    const { rpID } = resolveWebAuthnConfig(env, request.headers.origin);
    const options = await generateAuthenticationOptions({
      rpID,
      userVerification: 'required',
      allowCredentials: creds.map((c) => ({
        id: c.credentialId,
        transports: parseTransports(c.transports),
      })),
    });

    const challengeId = storeChallenge('unlock', options.challenge, user.id);
    return { challengeId, options };
  });

  app.post('/api/auth/passkeys/unlock/verify', { preHandler: [requireAuth] }, async (request) => {
    const body = verifyAuthBodySchema.parse(request.body);
    const user = request.currentUser;
    const stored = consumeChallenge(body.challengeId, 'unlock', user.id);
    const authResponse = body.response as AuthenticationResponseJSON;
    if (!authResponse || typeof authResponse.id !== 'string') {
      throw new HttpError(400, 'Некорректный ответ биометрии');
    }

    const credRow = db
      .select()
      .from(webauthnCredentials)
      .where(
        and(
          eq(webauthnCredentials.credentialId, authResponse.id),
          eq(webauthnCredentials.userId, user.id),
        ),
      )
      .get();

    if (!credRow) {
      throw new HttpError(403, 'Ключ не принадлежит текущему аккаунту');
    }

    const { rpID, expectedOrigin } = resolveWebAuthnConfig(env, request.headers.origin);
    let verification;
    try {
      verification = await verifyAuthenticationResponse({
        response: authResponse,
        expectedChallenge: stored.challenge,
        expectedOrigin,
        expectedRPID: rpID,
        credential: {
          id: credRow.credentialId,
          publicKey: new Uint8Array(Buffer.from(credRow.publicKey, 'base64')),
          counter: credRow.counter,
          transports: parseTransports(credRow.transports),
        },
        requireUserVerification: true,
      });
    } catch {
      throw new HttpError(401, 'Не удалось подтвердить биометрию');
    }

    if (!verification.verified) {
      throw new HttpError(401, 'Не удалось подтвердить биометрию');
    }

    const ts = now();
    db.update(webauthnCredentials)
      .set({
        counter: verification.authenticationInfo.newCounter,
        lastUsedAt: ts,
      })
      .where(eq(webauthnCredentials.id, credRow.id))
      .run();

    // Unlocking via biometrics also clears any prior PIN attempt counter for this session
    pinFailedAttempts.delete(request.sessionId);

    return { ok: true as const };
  });
}
