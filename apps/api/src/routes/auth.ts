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

function getPartner(db: AppDb, userId: string) {
  const row = db.select().from(users).where(ne(users.id, userId)).get();
  return row ? toPartnerDto(row) : null;
}

export function registerAuthRoutes(app: FastifyInstance, deps: AuthRoutesDeps): void {
  const { db, env, loginRateLimiter, userPinRateLimiter, hub, push } = deps;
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
    const ipKey = `ip:${request.ip || 'unknown'}`;
    const ipStatus = loginRateLimiter.check(ipKey);
    if (!ipStatus.allowed) {
      reply.header('Retry-After', String(ipStatus.retryAfterSeconds));
      return reply.code(429).send({
        error: 'Слишком много попыток входа. Попробуйте снова через несколько минут.',
        retryAfterSeconds: ipStatus.retryAfterSeconds,
      });
    }

    const globalStatus = globalLoginRateLimiter.check('global');
    if (!globalStatus.allowed) {
      reply.header('Retry-After', String(globalStatus.retryAfterSeconds));
      return reply.code(429).send({
        error: 'Слишком много попыток входа. Попробуйте снова через несколько минут.',
        retryAfterSeconds: globalStatus.retryAfterSeconds,
      });
    }

    const input = loginSchema.parse(request.body);
    const normalizedEmail = input.email.toLowerCase();
    const emailKey = `email:${normalizedEmail}`;

    const emailStatus = loginRateLimiter.check(emailKey);
    if (!emailStatus.allowed) {
      reply.header('Retry-After', String(emailStatus.retryAfterSeconds));
      return reply.code(429).send({
        error: 'Слишком много попыток входа. Попробуйте снова через несколько минут.',
        retryAfterSeconds: emailStatus.retryAfterSeconds,
      });
    }

    // Atomically reserve attempt slots BEFORE async Argon2id so concurrent bursts cannot bypass limits
    const ipReservation = loginRateLimiter.consume(ipKey);
    if (!ipReservation.status.allowed) {
      reply.header('Retry-After', String(ipReservation.status.retryAfterSeconds));
      return reply.code(429).send({
        error: 'Слишком много попыток входа. Попробуйте снова через несколько минут.',
        retryAfterSeconds: ipReservation.status.retryAfterSeconds,
      });
    }
    const globalReservation = globalLoginRateLimiter.consume('global');
    if (!globalReservation.status.allowed) {
      ipReservation.release();
      reply.header('Retry-After', String(globalReservation.status.retryAfterSeconds));
      return reply.code(429).send({
        error: 'Слишком много попыток входа. Попробуйте снова через несколько минут.',
        retryAfterSeconds: globalReservation.status.retryAfterSeconds,
      });
    }
    const emailReservation = loginRateLimiter.consume(emailKey);
    if (!emailReservation.status.allowed) {
      ipReservation.release();
      globalReservation.release();
      reply.header('Retry-After', String(emailReservation.status.retryAfterSeconds));
      return reply.code(429).send({
        error: 'Слишком много попыток входа. Попробуйте снова через несколько минут.',
        retryAfterSeconds: emailReservation.status.retryAfterSeconds,
      });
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
      if (retryAfter > 0) {
        reply.header('Retry-After', String(retryAfter));
      }
      throw new HttpError(401, 'Неверный email или пароль');
    }

    loginRateLimiter.reset(ipKey);
    loginRateLimiter.reset(emailKey);
    // Release only our own slot on the shared global counter without clearing other failed attempts
    globalReservation.release();
    userPinRateLimiter?.reset(`pin-user:${user.id}`);

    const userAgent =
      typeof request.headers['user-agent'] === 'string' ? request.headers['user-agent'] : '';
    const { token } = createSession(db, user.id, userAgent, env.SESSION_TTL_DAYS, now());
    setSessionCookie(reply, token, env);

    return {
      user: toUserDto(user, getUserPasskeyCount(db, user.id)),
      partner: getPartner(db, user.id),
    };
  });

  app.post('/api/auth/logout', { preHandler: [requireAuth] }, async (request, reply) => {
    push?.deleteSubscriptionsForSession(request.sessionId);
    db.delete(sessions).where(eq(sessions.id, request.sessionId)).run();
    hub?.disconnectSession(request.sessionId);
    clearSessionCookie(reply, env);
    return reply.code(204).send();
  });

  app.post('/api/auth/logout-all', { preHandler: [requireAuth] }, async (request, reply) => {
    push?.deleteSubscriptionsForUser(request.currentUser.id);
    db.delete(sessions).where(eq(sessions.userId, request.currentUser.id)).run();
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
    const existing = db
      .select({ id: sessions.id })
      .from(sessions)
      .where(and(eq(sessions.id, id), eq(sessions.userId, request.currentUser.id)))
      .get();

    if (!existing) {
      throw new HttpError(404, 'Сессия не найдена');
    }

    push?.deleteSubscriptionsForSession(id);
    db.delete(sessions)
      .where(and(eq(sessions.id, id), eq(sessions.userId, request.currentUser.id)))
      .run();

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

  app.post('/api/profile/password', { preHandler: [requireAuth] }, async (request, reply) => {
    const limitKey = `profile-auth:${request.currentUser.id}`;
    const limitStatus = profilePasswordRateLimiter.check(limitKey);
    if (!limitStatus.allowed) {
      reply.header('Retry-After', String(limitStatus.retryAfterSeconds));
      return reply.code(429).send({
        error: 'Слишком много неверных попыток ввода пароля. Попробуйте позже.',
        retryAfterSeconds: limitStatus.retryAfterSeconds,
      });
    }

    const input = changePasswordSchema.parse(request.body);

    const reservation = profilePasswordRateLimiter.consume(limitKey);
    if (!reservation.status.allowed) {
      reply.header('Retry-After', String(reservation.status.retryAfterSeconds));
      return reply.code(429).send({
        error: 'Слишком много неверных попыток ввода пароля. Попробуйте позже.',
        retryAfterSeconds: reservation.status.retryAfterSeconds,
      });
    }

    let valid: boolean;
    try {
      valid = await verifyPassword(request.currentUser.passwordHash, input.currentPassword);
    } catch (err) {
      reservation.release();
      throw err;
    }
    if (!valid) {
      const updated = profilePasswordRateLimiter.check(limitKey);
      if (!updated.allowed) {
        reply.header('Retry-After', String(updated.retryAfterSeconds));
      }
      throw new HttpError(400, 'Текущий пароль указан неверно');
    }

    profilePasswordRateLimiter.reset(limitKey);

    const nextHash = await hashPassword(input.newPassword);
    const updatedAt = now();

    db.transaction((tx) => {
      tx.update(users)
        .set({ passwordHash: nextHash, updatedAt })
        .where(eq(users.id, request.currentUser.id))
        .run();

      // Revoke all other sessions while keeping the current session active
      tx.delete(sessions)
        .where(and(eq(sessions.userId, request.currentUser.id), ne(sessions.id, request.sessionId)))
        .run();
    });

    push?.deleteSubscriptionsForUser(request.currentUser.id, request.sessionId);
    hub?.disconnectUserSessions(request.currentUser.id, request.sessionId);

    return { ok: true };
  });

  app.post('/api/profile/email', { preHandler: [requireAuth] }, async (request, reply) => {
    const limitKey = `profile-auth:${request.currentUser.id}`;
    const limitStatus = profilePasswordRateLimiter.check(limitKey);
    if (!limitStatus.allowed) {
      reply.header('Retry-After', String(limitStatus.retryAfterSeconds));
      return reply.code(429).send({
        error: 'Слишком много неверных попыток ввода пароля. Попробуйте позже.',
        retryAfterSeconds: limitStatus.retryAfterSeconds,
      });
    }

    const input = changeEmailSchema.parse(request.body);
    const normalizedEmail = input.newEmail.trim().toLowerCase();

    const reservation = profilePasswordRateLimiter.consume(limitKey);
    if (!reservation.status.allowed) {
      reply.header('Retry-After', String(reservation.status.retryAfterSeconds));
      return reply.code(429).send({
        error: 'Слишком много неверных попыток ввода пароля. Попробуйте позже.',
        retryAfterSeconds: reservation.status.retryAfterSeconds,
      });
    }

    let valid: boolean;
    try {
      valid = await verifyPassword(request.currentUser.passwordHash, input.currentPassword);
    } catch (err) {
      reservation.release();
      throw err;
    }
    if (!valid) {
      const updated = profilePasswordRateLimiter.check(limitKey);
      if (!updated.allowed) {
        reply.header('Retry-After', String(updated.retryAfterSeconds));
      }
      throw new HttpError(400, 'Текущий пароль указан неверно');
    }

    profilePasswordRateLimiter.reset(limitKey);

    if (normalizedEmail === request.currentUser.email.toLowerCase()) {
      throw new HttpError(400, 'Эта почта уже указана в вашем профиле');
    }

    const existing = db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.email, normalizedEmail), ne(users.id, request.currentUser.id)))
      .get();
    if (existing) {
      throw new HttpError(409, 'Эта почта уже занята другим пользователем');
    }

    const updatedAt = now();
    db.transaction((tx) => {
      tx.update(users)
        .set({ email: normalizedEmail, updatedAt })
        .where(eq(users.id, request.currentUser.id))
        .run();

      // Revoke all other sessions when email changes so stolen sessions cannot linger
      tx.delete(sessions)
        .where(and(eq(sessions.userId, request.currentUser.id), ne(sessions.id, request.sessionId)))
        .run();
    });

    push?.deleteSubscriptionsForUser(request.currentUser.id, request.sessionId);
    hub?.disconnectUserSessions(request.currentUser.id, request.sessionId);

    const updated = db.select().from(users).where(eq(users.id, request.currentUser.id)).get();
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
