import { type FastifyRequest } from 'fastify';
import { verifyPassword } from './crypto.js';
import { HttpError } from './errors.js';
import { type LoginRateLimiter, type RateLimitReservation } from './rate-limit.js';

export const PASSWORD_RATE_LIMIT_MESSAGE =
  'Слишком много неверных попыток ввода пароля. Попробуйте позже.';

export function extractUserAgent(request: FastifyRequest): string {
  return typeof request.headers['user-agent'] === 'string' ? request.headers['user-agent'] : '';
}

export function extractIpKey(request: FastifyRequest): string {
  return `ip:${request.ip || 'unknown'}`;
}

/**
 * Throws HttpError(429) with `retryAfterSeconds` (automatically emitted as `Retry-After` header
 * and JSON body field by the Fastify error handler) if the limiter key is currently exhausted.
 */
export function assertRateLimitAllowed(
  limiter: LoginRateLimiter,
  key: string,
  message: string,
): void {
  const status = limiter.check(key);
  if (!status.allowed) {
    throw new HttpError(429, message, status.retryAfterSeconds);
  }
}

/**
 * Synchronously reserves a rate-limit slot before an async check (e.g. Argon2id) or throws 429.
 */
export function reserveRateLimitOrThrow(
  limiter: LoginRateLimiter,
  key: string,
  message: string,
): RateLimitReservation {
  const reservation = limiter.consume(key);
  if (!reservation.status.allowed) {
    throw new HttpError(429, message, reservation.status.retryAfterSeconds);
  }
  return reservation;
}

/**
 * Shared current-password confirmation helper for authenticated security/profile actions
 * (`/api/profile/password`, `/api/profile/email`, `/api/auth/pin`, `/api/auth/passkeys/register/options`).
 *
 * Uses HTTP 400 uniformly on a wrong confirmation password (reserving 401 for unauthenticated/
 * expired sessions and login/PIN/passkey verification) and always includes `retryAfterSeconds`
 * when the shared per-user limiter is exhausted.
 */
export async function assertCurrentPassword(params: {
  limiter: LoginRateLimiter;
  userId: string;
  passwordHash: string;
  currentPassword: string;
}): Promise<void> {
  const { limiter, userId, passwordHash, currentPassword } = params;
  const rateKey = `profile-auth:${userId}`;
  const reservation = reserveRateLimitOrThrow(limiter, rateKey, PASSWORD_RATE_LIMIT_MESSAGE);

  let ok: boolean;
  try {
    ok = await verifyPassword(passwordHash, currentPassword);
  } catch (err) {
    reservation.release();
    throw err;
  }

  if (!ok) {
    const updated = limiter.check(rateKey);
    throw new HttpError(
      400,
      'Текущий пароль указан неверно',
      updated.allowed ? undefined : updated.retryAfterSeconds,
    );
  }

  limiter.reset(rateKey);
}
