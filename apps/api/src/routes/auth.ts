import {
  changeEmailSchema,
  changePasswordSchema,
  loginSchema,
  updateProfileSchema,
  type SessionDto,
} from '@budget/shared';
import { and, desc, eq, gt, ne } from 'drizzle-orm';
import { type FastifyInstance } from 'fastify';
import { z } from 'zod';
import { type AppDb } from '../db/index.js';
import { sessions, users } from '../db/schema.js';
import { type AppEnv } from '../env.js';
import { getDummyPasswordHash, hashPassword, verifyPassword } from '../lib/crypto.js';
import {
  assertCurrentPassword,
  assertRateLimitAllowed,
  extractIpKey,
  extractUserAgent,
  PASSWORD_RATE_LIMIT_MESSAGE,
  reserveRateLimitOrThrow,
} from '../lib/auth-helpers.js';
import { HttpError } from '../lib/errors.js';
import { LoginRateLimiter } from '../lib/rate-limit.js';
import {
  clearSessionCookie,
  createRequireAuth,
  createSession,
  setSessionCookie,
} from '../plugins/auth.js';
import {
  removePushSubscriptionsForSession,
  removePushSubscriptionsForUser,
  type PushService,
} from '../push/service.js';
import { type RealtimeHub } from '../realtime/hub.js';
import { getPartner, getUserPasskeyCount, toUserDto } from '../services/users.js';

const LOGIN_RATE_LIMIT_MESSAGE =
  'Слишком много попыток входа. Попробуйте снова через несколько минут.';

export interface AuthRoutesDeps {
  db: AppDb;
  env: AppEnv;
  loginRateLimiter: LoginRateLimiter;
  globalLoginRateLimiter?: LoginRateLimiter;
  profilePasswordRateLimiter?: LoginRateLimiter;
  userPinRateLimiter?: LoginRateLimiter;
  hub?: RealtimeHub;
  push?: PushService;
  now?: () => number;
}

const sessionIdParamSchema = z.object({
  id: z.string().min(1).max(80),
});

export function registerAuthRoutes(app: FastifyInstance, deps: AuthRoutesDeps): void {
  const { db, env, loginRateLimiter, userPinRateLimiter, hub } = deps;
  const now = deps.now ?? (() => Date.now());
  const globalLoginRateLimiter =
    deps.globalLoginRateLimiter ??
    new LoginRateLimiter({
      maxAttempts: 20,
      windowMs: 15 * 60 * 1000, // 20 failed logins per 15 min across all IPs/emails
      now,
    });
  const profilePasswordRateLimiter =
    deps.profilePasswordRateLimiter ??
    new LoginRateLimiter({
      maxAttempts: 5,
      windowMs: 15 * 60 * 1000, // 5 failed password checks per 15 min per user
      now,
    });
  const requireAuth = createRequireAuth(db, env, now);

  app.post('/api/auth/login', async (request, reply) => {
    const ipKey = extractIpKey(request);
    assertRateLimitAllowed(loginRateLimiter, ipKey, LOGIN_RATE_LIMIT_MESSAGE);
    assertRateLimitAllowed(globalLoginRateLimiter, 'global', LOGIN_RATE_LIMIT_MESSAGE);

    const input = loginSchema.parse(request.body);
    const normalizedEmail = input.email.toLowerCase();
    const emailKey = `email:${normalizedEmail}`;

    assertRateLimitAllowed(loginRateLimiter, emailKey, LOGIN_RATE_LIMIT_MESSAGE);

    // Atomically reserve attempt slots BEFORE async Argon2id so concurrent bursts cannot bypass limits
    const ipReservation = reserveRateLimitOrThrow(
      loginRateLimiter,
      ipKey,
      LOGIN_RATE_LIMIT_MESSAGE,
    );
    let globalReservation;
    try {
      globalReservation = reserveRateLimitOrThrow(
        globalLoginRateLimiter,
        'global',
        LOGIN_RATE_LIMIT_MESSAGE,
      );
    } catch (err) {
      ipReservation.release();
      throw err;
    }
    let emailReservation;
    try {
      emailReservation = reserveRateLimitOrThrow(
        loginRateLimiter,
        emailKey,
        LOGIN_RATE_LIMIT_MESSAGE,
      );
    } catch (err) {
      ipReservation.release();
      globalReservation.release();
      throw err;
    }

    const user = db.select().from(users).where(eq(users.email, normalizedEmail)).get();

    // Always run Argon2id verification even for unknown emails to prevent timing-based email enumeration
    let isValid: boolean;
    try {
      isValid = user
        ? await verifyPassword(user.passwordHash, input.password)
        : await verifyPassword(await getDummyPasswordHash(), input.password).then(() => false);
    } catch (err) {
      ipReservation.release();
      globalReservation.release();
      emailReservation.release();
      throw err;
    }

    if (!user || !isValid) {
      const updatedIp = loginRateLimiter.check(ipKey);
      const updatedEmail = loginRateLimiter.check(emailKey);
      const updatedGlobal = globalLoginRateLimiter.check('global');
      const retryAfter = Math.max(
        updatedIp.allowed ? 0 : updatedIp.retryAfterSeconds,
        updatedEmail.allowed ? 0 : updatedEmail.retryAfterSeconds,
        updatedGlobal.allowed ? 0 : updatedGlobal.retryAfterSeconds,
      );
      throw new HttpError(
        401,
        'Неверный email или пароль',
        retryAfter > 0 ? retryAfter : undefined,
      );
    }

    loginRateLimiter.reset(ipKey);
    loginRateLimiter.reset(emailKey);
    // Release only our own slot on the shared global counter without clearing other failed attempts
    globalReservation.release();
    userPinRateLimiter?.reset(`pin-user:${user.id}`);

    const userAgent = extractUserAgent(request);
    const { token } = createSession(db, user.id, userAgent, env.SESSION_TTL_DAYS, now());
    setSessionCookie(reply, token, env);

    return {
      user: toUserDto(user, getUserPasskeyCount(db, user.id)),
      partner: getPartner(db, user.id),
    };
  });

  app.post('/api/auth/logout', { preHandler: [requireAuth] }, async (request, reply) => {
    db.transaction((tx) => {
      removePushSubscriptionsForSession(tx, request.sessionId);
      tx.delete(sessions).where(eq(sessions.id, request.sessionId)).run();
    });
    hub?.disconnectSession(request.sessionId);
    clearSessionCookie(reply, env);
    return reply.code(204).send();
  });

  app.post('/api/auth/logout-all', { preHandler: [requireAuth] }, async (request, reply) => {
    db.transaction((tx) => {
      removePushSubscriptionsForUser(tx, request.currentUser.id);
      tx.delete(sessions).where(eq(sessions.userId, request.currentUser.id)).run();
    });
    hub?.disconnectUserSessions(request.currentUser.id);
    clearSessionCookie(reply, env);
    return reply.code(204).send();
  });

  app.get('/api/auth/me', { preHandler: [requireAuth] }, async (request) => {
    return {
      user: toUserDto(request.currentUser, getUserPasskeyCount(db, request.currentUser.id)),
      partner: getPartner(db, request.currentUser.id),
    };
  });

  app.get('/api/auth/sessions', { preHandler: [requireAuth] }, async (request) => {
    const currentNow = now();
    const rows = db
      .select({
        id: sessions.id,
        userAgent: sessions.userAgent,
        createdAt: sessions.createdAt,
        lastSeenAt: sessions.lastSeenAt,
        expiresAt: sessions.expiresAt,
      })
      .from(sessions)
      .where(and(eq(sessions.userId, request.currentUser.id), gt(sessions.expiresAt, currentNow)))
      .orderBy(desc(sessions.lastSeenAt))
      .all();

    const list: SessionDto[] = rows
      .map((row) => ({
        ...row,
        isCurrent: row.id === request.sessionId,
      }))
      .sort((a, b) => {
        if (a.isCurrent !== b.isCurrent) return a.isCurrent ? -1 : 1;
        return b.lastSeenAt - a.lastSeenAt;
      });

    return { sessions: list };
  });

  app.delete('/api/auth/sessions/:id', { preHandler: [requireAuth] }, async (request, reply) => {
    const { id } = sessionIdParamSchema.parse(request.params);
    const userId = request.currentUser.id;

    db.transaction((tx) => {
      const existing = tx
        .select({ id: sessions.id })
        .from(sessions)
        .where(and(eq(sessions.id, id), eq(sessions.userId, userId)))
        .get();

      if (!existing) {
        throw new HttpError(404, 'Сессия не найдена');
      }

      removePushSubscriptionsForSession(tx, id);
      tx.delete(sessions)
        .where(and(eq(sessions.id, id), eq(sessions.userId, userId)))
        .run();
    });

    hub?.disconnectSession(id);

    if (id === request.sessionId) {
      clearSessionCookie(reply, env);
    }

    return reply.code(204).send();
  });

  app.patch('/api/profile', { preHandler: [requireAuth] }, async (request) => {
    const input = updateProfileSchema.parse(request.body);
    const updatedAt = now();

    const patch: Partial<typeof users.$inferInsert> = { updatedAt };
    if (input.name !== undefined) patch.name = input.name;
    if (input.avatarColor !== undefined) patch.avatarColor = input.avatarColor;
    if (input.theme !== undefined) patch.theme = input.theme;
    if (input.hapticsEnabled !== undefined) patch.hapticsEnabled = input.hapticsEnabled;

    db.update(users).set(patch).where(eq(users.id, request.currentUser.id)).run();

    const updated = db.select().from(users).where(eq(users.id, request.currentUser.id)).get();
    if (!updated) {
      throw new HttpError(404, 'Пользователь не найден');
    }

    const changedPublicProfile = input.name !== undefined || input.avatarColor !== undefined;
    hub?.broadcastSync(
      changedPublicProfile
        ? {
            entities: [
              'profile',
              'overview',
              'transactions',
              'goals',
              'together',
              'games',
              'analytics',
              'purchases',
              'recurring',
            ],
            actorId: request.currentUser.id,
          }
        : {
            entities: ['profile'],
            actorId: request.currentUser.id,
            onlyUserId: request.currentUser.id,
          },
    );

    return { user: toUserDto(updated, getUserPasskeyCount(db, updated.id)) };
  });

  app.post('/api/profile/password', { preHandler: [requireAuth] }, async (request) => {
    const user = request.currentUser;
    assertRateLimitAllowed(
      profilePasswordRateLimiter,
      `profile-auth:${user.id}`,
      PASSWORD_RATE_LIMIT_MESSAGE,
    );

    const input = changePasswordSchema.parse(request.body);
    await assertCurrentPassword({
      limiter: profilePasswordRateLimiter,
      userId: user.id,
      passwordHash: user.passwordHash,
      currentPassword: input.currentPassword,
    });

    const nextHash = await hashPassword(input.newPassword);
    const updatedAt = now();

    db.transaction((tx) => {
      tx.update(users)
        .set({ passwordHash: nextHash, updatedAt })
        .where(eq(users.id, user.id))
        .run();

      // Revoke all other sessions and their push subscriptions atomically while keeping current session
      removePushSubscriptionsForUser(tx, user.id, request.sessionId);
      tx.delete(sessions)
        .where(and(eq(sessions.userId, user.id), ne(sessions.id, request.sessionId)))
        .run();
    });

    hub?.disconnectUserSessions(user.id, request.sessionId);

    return { ok: true };
  });

  app.post('/api/profile/email', { preHandler: [requireAuth] }, async (request) => {
    const user = request.currentUser;
    assertRateLimitAllowed(
      profilePasswordRateLimiter,
      `profile-auth:${user.id}`,
      PASSWORD_RATE_LIMIT_MESSAGE,
    );

    const input = changeEmailSchema.parse(request.body);
    const normalizedEmail = input.newEmail.trim().toLowerCase();

    await assertCurrentPassword({
      limiter: profilePasswordRateLimiter,
      userId: user.id,
      passwordHash: user.passwordHash,
      currentPassword: input.currentPassword,
    });

    if (normalizedEmail === user.email.toLowerCase()) {
      throw new HttpError(400, 'Эта почта уже указана в вашем профиле');
    }

    const updatedAt = now();
    const updated = db.transaction((tx) => {
      const existing = tx
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.email, normalizedEmail), ne(users.id, user.id)))
        .get();
      if (existing) {
        throw new HttpError(409, 'Эта почта уже занята другим пользователем');
      }

      tx.update(users)
        .set({ email: normalizedEmail, updatedAt })
        .where(eq(users.id, user.id))
        .run();

      // Revoke all other sessions and their push subscriptions atomically when email changes
      removePushSubscriptionsForUser(tx, user.id, request.sessionId);
      tx.delete(sessions)
        .where(and(eq(sessions.userId, user.id), ne(sessions.id, request.sessionId)))
        .run();

      return tx.select().from(users).where(eq(users.id, user.id)).get();
    });

    hub?.disconnectUserSessions(user.id, request.sessionId);

    if (!updated) {
      throw new HttpError(404, 'Пользователь не найден');
    }

    hub?.broadcastSync({
      entities: ['profile'],
      actorId: request.currentUser.id,
      onlyUserId: request.currentUser.id,
    });

    return { user: toUserDto(updated, getUserPasskeyCount(db, updated.id)) };
  });
}
