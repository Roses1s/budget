import {
  changeEmailSchema,
  changePasswordSchema,
  loginSchema,
  updateProfileSchema,
} from '@budget/shared';
import { and, eq, ne } from 'drizzle-orm';
import { type FastifyInstance } from 'fastify';
import { type AppDb } from '../db/index.js';
import { sessions, users } from '../db/schema.js';
import { type AppEnv } from '../env.js';
import { hashPassword, verifyPassword } from '../lib/crypto.js';
import { HttpError } from '../lib/errors.js';
import { type LoginRateLimiter } from '../lib/rate-limit.js';
import {
  clearSessionCookie,
  createRequireAuth,
  createSession,
  setSessionCookie,
} from '../plugins/auth.js';
import { type RealtimeHub } from '../realtime/hub.js';
import { toPartnerDto, toUserDto } from '../services/users.js';

export interface AuthRoutesDeps {
  db: AppDb;
  env: AppEnv;
  loginRateLimiter: LoginRateLimiter;
  hub?: RealtimeHub;
  now?: () => number;
}

function getPartner(db: AppDb, userId: string) {
  const row = db.select().from(users).where(ne(users.id, userId)).get();
  return row ? toPartnerDto(row) : null;
}

export function registerAuthRoutes(app: FastifyInstance, deps: AuthRoutesDeps): void {
  const { db, env, loginRateLimiter, hub } = deps;
  const now = deps.now ?? (() => Date.now());
  const requireAuth = createRequireAuth(db, env, now);

  app.post('/api/auth/login', async (request, reply) => {
    const rateKey = request.ip || 'unknown';
    const limitStatus = loginRateLimiter.check(rateKey);
    if (!limitStatus.allowed) {
      reply.header('Retry-After', String(limitStatus.retryAfterSeconds));
      return reply.code(429).send({
        error: 'Слишком много попыток входа. Попробуйте снова через несколько минут.',
        retryAfterSeconds: limitStatus.retryAfterSeconds,
      });
    }

    const input = loginSchema.parse(request.body);
    const normalizedEmail = input.email.toLowerCase();

    const user = db.select().from(users).where(eq(users.email, normalizedEmail)).get();

    // Always verify against a hash (or return false) to avoid trivial timing leaks
    const isValid = user ? await verifyPassword(user.passwordHash, input.password) : false;

    if (!user || !isValid) {
      const updated = loginRateLimiter.recordAttempt(rateKey);
      if (!updated.allowed) {
        reply.header('Retry-After', String(updated.retryAfterSeconds));
      }
      throw new HttpError(401, 'Неверный email или пароль');
    }

    loginRateLimiter.reset(rateKey);

    const userAgent =
      typeof request.headers['user-agent'] === 'string' ? request.headers['user-agent'] : '';
    const { token } = createSession(db, user.id, userAgent, env.SESSION_TTL_DAYS, now());
    setSessionCookie(reply, token, env);

    return {
      user: toUserDto(user),
      partner: getPartner(db, user.id),
    };
  });

  app.post('/api/auth/logout', { preHandler: [requireAuth] }, async (request, reply) => {
    db.delete(sessions).where(eq(sessions.id, request.sessionId)).run();
    clearSessionCookie(reply, env);
    return reply.code(204).send();
  });

  app.post('/api/auth/logout-all', { preHandler: [requireAuth] }, async (request, reply) => {
    db.delete(sessions).where(eq(sessions.userId, request.currentUser.id)).run();
    clearSessionCookie(reply, env);
    return reply.code(204).send();
  });

  app.get('/api/auth/me', { preHandler: [requireAuth] }, async (request) => {
    return {
      user: toUserDto(request.currentUser),
      partner: getPartner(db, request.currentUser.id),
    };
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

    hub?.broadcastSync({
      entities: ['profile', 'overview', 'transactions', 'goals'],
      actorId: request.currentUser.id,
    });

    return { user: toUserDto(updated) };
  });

  app.post('/api/profile/password', { preHandler: [requireAuth] }, async (request) => {
    const input = changePasswordSchema.parse(request.body);

    const valid = await verifyPassword(request.currentUser.passwordHash, input.currentPassword);
    if (!valid) {
      throw new HttpError(400, 'Текущий пароль указан неверно');
    }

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

    return { ok: true };
  });

  app.post('/api/profile/email', { preHandler: [requireAuth] }, async (request) => {
    const input = changeEmailSchema.parse(request.body);
    const normalizedEmail = input.newEmail.trim().toLowerCase();

    const valid = await verifyPassword(request.currentUser.passwordHash, input.currentPassword);
    if (!valid) {
      throw new HttpError(400, 'Текущий пароль указан неверно');
    }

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
    db.update(users)
      .set({ email: normalizedEmail, updatedAt })
      .where(eq(users.id, request.currentUser.id))
      .run();

    const updated = db.select().from(users).where(eq(users.id, request.currentUser.id)).get();
    if (!updated) {
      throw new HttpError(404, 'Пользователь не найден');
    }

    hub?.broadcastSync({
      entities: ['profile'],
      actorId: request.currentUser.id,
    });

    return { user: toUserDto(updated) };
  });
}
