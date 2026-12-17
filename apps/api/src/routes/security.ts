/**
 * Эндпоинты безопасности:
 * - 4-значный код-пароль (PIN, Argon2id-хэш, 5 попыток -> сброс текущей сессии);
 * - WebAuthn / Passkeys (Face ID, Touch ID, отпечаток Android) для беспарольного входа
 *   на `/login` и быстрой разблокировки экрана App Lock.
 */
import {
  registerPasskeyOptionsSchema,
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
import { type PushService } from '../push/service.js';
import { type RealtimeHub } from '../realtime/hub.js';
import { getUserPasskeyCount, toPartnerDto, toUserDto } from '../services/users.js';

export interface SecurityRoutesDeps {
  db: AppDb;
  env: AppEnv;
  loginRateLimiter: LoginRateLimiter;
  globalLoginRateLimiter?: LoginRateLimiter;
  profilePasswordRateLimiter?: LoginRateLimiter;
  hub?: RealtimeHub;
  push?: PushService;
  now?: () => number;
}

const RP_NAME = 'Таня и Ваня';
const CHALLENGE_TTL_MS = 5 * 60 * 1000;
const MAX_AUTH_CHALLENGES = 100;
const MAX_LOGIN_CHALLENGES = 100;
const MAX_PIN_ATTEMPTS = 5;
const MAX_PIN_TRACKED_SESSIONS = 200;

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
  const { db, env, loginRateLimiter, hub, push } = deps;
  const now = deps.now ?? (() => Date.now());
  const requireAuth = createRequireAuth(db, env, now);

  const globalLoginRateLimiter =
    deps.globalLoginRateLimiter ??
    new LoginRateLimiter({
      maxAttempts: 20,
      windowMs: 15 * 60 * 1000,
      now,
    });

  const passwordCheckLimiter =
    deps.profilePasswordRateLimiter ??
    new LoginRateLimiter({
      maxAttempts: 5,
      windowMs: 15 * 60 * 1000,
      now,
    });

  const passkeyLoginOptionsLimiter = new LoginRateLimiter({
    maxAttempts: 20,
    windowMs: 5 * 60 * 1000, // Prevent anonymous challenge-store flood per IP
    now,
  });

  const passkeyUnlockLimiter = new LoginRateLimiter({
    maxAttempts: 10,
    windowMs: 5 * 60 * 1000, // Soft per-session cap on failed biometric unlock verifications
    now,
  });

  // Separate one-time challenge stores so unauthenticated login floods can never evict authenticated challenges
  const authChallenges = new Map<string, StoredChallenge>();
  const loginChallenges = new Map<string, StoredChallenge>();
  const pinFailedAttempts = new Map<string, number>();

  function getChallengeMap(kind: StoredChallenge['kind']): {
    store: Map<string, StoredChallenge>;
    max: number;
  } {
    return kind === 'login'
      ? { store: loginChallenges, max: MAX_LOGIN_CHALLENGES }
      : { store: authChallenges, max: MAX_AUTH_CHALLENGES };
  }

  function pruneChallenges(store: Map<string, StoredChallenge>, max: number, ts: number): void {
    for (const [key, item] of store.entries()) {
      if (item.expiresAt <= ts) {
        store.delete(key);
      }
    }
    if (store.size > max) {
      const overflow = store.size - max;
      let removed = 0;
      for (const key of store.keys()) {
        store.delete(key);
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
    const { store, max } = getChallengeMap(kind);
    pruneChallenges(store, max, ts);
    const id = generateId('chl');
    store.set(id, {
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
    const { store } = getChallengeMap(expectedKind);
    const item = store.get(challengeId);
    // Always delete on read so a challenge can never be replayed
    store.delete(challengeId);
    if (!item || item.expiresAt <= ts || item.kind !== expectedKind) {
      throw new HttpError(400, 'Сессия биометрии истекла — попробуйте ещё раз');
    }
    if (expectedUserId !== null && item.userId !== expectedUserId) {
      throw new HttpError(403, 'Недействительный запрос биометрии');
    }
    return item;
  }

  async function assertCurrentPassword(
    userId: string,
    passwordHash: string,
    currentPassword: string,
    reply: { header: (name: string, value: string) => unknown },
  ): Promise<void> {
    const rateKey = `profile-auth:${userId}`;
    const rateStatus = passwordCheckLimiter.check(rateKey);
    if (!rateStatus.allowed) {
      reply.header('Retry-After', String(rateStatus.retryAfterSeconds));
      throw new HttpError(429, 'Слишком много попыток проверки пароля. Подождите 15 минут.');
    }

    const ok = await verifyPassword(passwordHash, currentPassword);
    if (!ok) {
      const updated = passwordCheckLimiter.recordAttempt(rateKey);
      if (!updated.allowed) {
        reply.header('Retry-After', String(updated.retryAfterSeconds));
      }
      throw new HttpError(401, 'Текущий пароль указан неверно');
    }
    passwordCheckLimiter.reset(rateKey);
  }

  // ==================== 4-DIGIT PIN CODE ====================

  app.post('/api/auth/pin', { preHandler: [requireAuth] }, async (request, reply) => {
    const input = setPinSchema.parse(request.body);
    await assertCurrentPassword(
      request.currentUser.id,
      request.currentUser.passwordHash,
      input.currentPassword,
      reply,
    );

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
    await assertCurrentPassword(
      request.currentUser.id,
      request.currentUser.passwordHash,
      input.currentPassword,
      reply,
    );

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
      // Security lockout: invalidate current session, revoke push subscription, and close WebSocket
      pinFailedAttempts.delete(request.sessionId);
      push?.deleteSubscriptionsForSession(request.sessionId);
      db.delete(sessions).where(eq(sessions.id, request.sessionId)).run();
      hub?.disconnectSession(request.sessionId);
      clearSessionCookie(reply, env);
      return reply.code(401).send({
        error: 'Слишком много неверных попыток. Войдите по паролю или биометрии.',
        code: 'PIN_LOCKOUT',
        remainingAttempts: 0,
      });
    }

    pinFailedAttempts.delete(request.sessionId);
    pinFailedAttempts.set(request.sessionId, attempts);
    while (pinFailedAttempts.size > MAX_PIN_TRACKED_SESSIONS) {
      const oldest = pinFailedAttempts.keys().next().value;
      if (oldest === undefined) break;
      pinFailedAttempts.delete(oldest);
    }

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
    async (request, reply) => {
      const input = registerPasskeyOptionsSchema.parse(request.body);
      const user = request.currentUser;
      await assertCurrentPassword(user.id, user.passwordHash, input.currentPassword, reply);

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

    const globalStatus = globalLoginRateLimiter.check('global');
    if (!globalStatus.allowed) {
      reply.header('Retry-After', String(globalStatus.retryAfterSeconds));
      throw new HttpError(429, 'Слишком много попыток входа. Попробуйте позже.');
    }

    const optStatus = passkeyLoginOptionsLimiter.check(ipKey);
    if (!optStatus.allowed) {
      reply.header('Retry-After', String(optStatus.retryAfterSeconds));
      throw new HttpError(429, 'Слишком частые запросы биометрии. Подождите пару минут.');
    }
    passkeyLoginOptionsLimiter.recordAttempt(ipKey);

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

    const globalStatus = globalLoginRateLimiter.check('global');
    if (!globalStatus.allowed) {
      reply.header('Retry-After', String(globalStatus.retryAfterSeconds));
      throw new HttpError(429, 'Слишком много попыток входа. Попробуйте позже.');
    }

    const body = verifyAuthBodySchema.parse(request.body);
    const stored = consumeChallenge(body.challengeId, 'login', null);
    const authResponse = body.response as AuthenticationResponseJSON;
    if (!authResponse || typeof authResponse.id !== 'string') {
      loginRateLimiter.recordAttempt(ipKey);
      globalLoginRateLimiter.recordAttempt('global');
      throw new HttpError(400, 'Некорректный ответ биометрии');
    }

    const credRow = db
      .select()
      .from(webauthnCredentials)
      .where(eq(webauthnCredentials.credentialId, authResponse.id))
      .get();
    if (!credRow) {
      loginRateLimiter.recordAttempt(ipKey);
      globalLoginRateLimiter.recordAttempt('global');
      return reply.code(401).send({
        error: 'Ключ не найден. Войдите по почте и паролю и привяжите биометрию.',
        code: 'PASSKEY_NOT_FOUND',
      });
    }

    const user = db.select().from(users).where(eq(users.id, credRow.userId)).get();
    if (!user) {
      loginRateLimiter.recordAttempt(ipKey);
      globalLoginRateLimiter.recordAttempt('global');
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
      globalLoginRateLimiter.recordAttempt('global');
      throw new HttpError(401, 'Не удалось подтвердить биометрию');
    }

    if (!verification.verified) {
      loginRateLimiter.recordAttempt(ipKey);
      globalLoginRateLimiter.recordAttempt('global');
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

  app.post(
    '/api/auth/passkeys/unlock/verify',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const unlockRateKey = `unlock:${request.sessionId}`;
      const unlockRate = passkeyUnlockLimiter.check(unlockRateKey);
      if (!unlockRate.allowed) {
        reply.header('Retry-After', String(unlockRate.retryAfterSeconds));
        throw new HttpError(
          429,
          'Слишком много попыток биометрии. Подождите пару минут или введите код-пароль.',
        );
      }

      const body = verifyAuthBodySchema.parse(request.body);
      const user = request.currentUser;
      const stored = consumeChallenge(body.challengeId, 'unlock', user.id);
      const authResponse = body.response as AuthenticationResponseJSON;
      if (!authResponse || typeof authResponse.id !== 'string') {
        passkeyUnlockLimiter.recordAttempt(unlockRateKey);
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
        passkeyUnlockLimiter.recordAttempt(unlockRateKey);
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
        passkeyUnlockLimiter.recordAttempt(unlockRateKey);
        throw new HttpError(401, 'Не удалось подтвердить биометрию');
      }

      if (!verification.verified) {
        passkeyUnlockLimiter.recordAttempt(unlockRateKey);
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

      // Unlocking via biometrics also clears any prior PIN/unlock attempt counters for this session
      pinFailedAttempts.delete(request.sessionId);
      passkeyUnlockLimiter.reset(unlockRateKey);

      return { ok: true as const };
    },
  );
}
