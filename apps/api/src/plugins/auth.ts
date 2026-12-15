import { eq, lt } from 'drizzle-orm';
import { type FastifyReply, type FastifyRequest } from 'fastify';
import { type AppDb } from '../db/index.js';
import { sessions, users, type UserRow } from '../db/schema.js';
import { type AppEnv } from '../env.js';
import { generateId, generateSessionToken, hashSessionToken } from '../lib/crypto.js';
import { HttpError } from '../lib/errors.js';

export const SESSION_COOKIE_NAME = 'tv_session';
const DAY_MS = 24 * 60 * 60 * 1000;
const LAST_SEEN_TOUCH_MS = 5 * 60 * 1000;

declare module 'fastify' {
  interface FastifyRequest {
    currentUser: UserRow;
    sessionId: string;
  }
}

export function setSessionCookie(reply: FastifyReply, token: string, env: AppEnv): void {
  reply.setCookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: env.SESSION_TTL_DAYS * 24 * 60 * 60,
  });
}

export function clearSessionCookie(reply: FastifyReply, env: AppEnv): void {
  reply.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
  });
}

export function createSession(
  db: AppDb,
  userId: string,
  userAgent: string,
  ttlDays: number,
  now = Date.now(),
): { sessionId: string; token: string; expiresAt: number } {
  const sessionId = generateId('ses');
  const token = generateSessionToken();
  const tokenHash = hashSessionToken(token);
  const expiresAt = now + ttlDays * DAY_MS;

  // Opportunistically clean expired sessions
  db.delete(sessions).where(lt(sessions.expiresAt, now)).run();

  db.insert(sessions)
    .values({
      id: sessionId,
      userId,
      tokenHash,
      userAgent: userAgent.slice(0, 250),
      createdAt: now,
      lastSeenAt: now,
      expiresAt,
    })
    .run();

  return { sessionId, token, expiresAt };
}

export interface VerifiedSession {
  sessionId: string;
  user: UserRow;
  renewed: boolean;
}

export function verifySessionToken(
  db: AppDb,
  token: string,
  ttlDays: number,
  now = Date.now(),
): VerifiedSession | null {
  if (!token) return null;
  const tokenHash = hashSessionToken(token);

  const row = db
    .select({
      session: sessions,
      user: users,
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(eq(sessions.tokenHash, tokenHash))
    .get();

  if (!row) return null;

  if (row.session.expiresAt <= now) {
    db.delete(sessions).where(eq(sessions.id, row.session.id)).run();
    return null;
  }

  // Sliding renewal: extend session when less than half TTL remains;
  // otherwise opportunistically touch lastSeenAt every 5 minutes for device activity visibility.
  const halfTtlMs = (ttlDays * DAY_MS) / 2;
  let renewed = false;
  if (row.session.expiresAt - now < halfTtlMs) {
    const nextExpiresAt = now + ttlDays * DAY_MS;
    db.update(sessions)
      .set({ lastSeenAt: now, expiresAt: nextExpiresAt })
      .where(eq(sessions.id, row.session.id))
      .run();
    renewed = true;
  } else if (now - row.session.lastSeenAt >= LAST_SEEN_TOUCH_MS) {
    db.update(sessions).set({ lastSeenAt: now }).where(eq(sessions.id, row.session.id)).run();
  }

  return {
    sessionId: row.session.id,
    user: row.user,
    renewed,
  };
}

export function createRequireAuth(db: AppDb, env: AppEnv, now: () => number = () => Date.now()) {
  return async function requireAuth(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const rawToken = request.cookies?.[SESSION_COOKIE_NAME];
    if (!rawToken) {
      throw new HttpError(401, 'Требуется авторизация');
    }

    const verified = verifySessionToken(db, rawToken, env.SESSION_TTL_DAYS, now());
    if (!verified) {
      clearSessionCookie(reply, env);
      throw new HttpError(401, 'Сессия истекла, войдите снова');
    }

    if (verified.renewed) {
      setSessionCookie(reply, rawToken, env);
    }

    request.currentUser = verified.user;
    request.sessionId = verified.sessionId;
  };
}
