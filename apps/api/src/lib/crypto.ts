import crypto from 'node:crypto';
import { hash, verify } from '@node-rs/argon2';
import { HttpError } from './errors.js';

// OWASP-aligned Argon2id (algorithm = 2) parameters tuned for a 2 GB RAM VPS
const ARGON2_OPTIONS = {
  algorithm: 2, // Algorithm.Argon2id
  memoryCost: 19_456, // 19 MiB
  timeCost: 2,
  parallelism: 1,
};

// Cap simultaneous Argon2id allocations (~76 MiB peak RAM) under systemd MemoryMax=600M,
// while allowing a tiny FIFO queue so concurrent partner/E2E logins do not spuriously get 429.
export const MAX_CONCURRENT_ARGON2 = 4;
export const MAX_QUEUED_ARGON2 = 4;

export class Argon2BusyError extends HttpError {
  constructor() {
    super(429, 'Сервер занят проверкой доступа. Попробуйте через пару секунд.', 2);
    this.name = 'Argon2BusyError';
  }
}

/**
 * Bounded semaphore with a small bounded queue to prevent memory-hard Argon2id OOM floods.
 */
export class Argon2ConcurrencyLimiter {
  private active = 0;
  private readonly queue: Array<() => void> = [];

  constructor(
    private readonly maxConcurrent: number,
    private readonly maxQueued: number,
  ) {}

  async run<T>(task: () => Promise<T>): Promise<T> {
    if (this.active < this.maxConcurrent) {
      this.active += 1;
    } else {
      if (this.queue.length >= this.maxQueued) {
        throw new Argon2BusyError();
      }
      // The exiting task transfers its active slot directly to us in `finally`,
      // so we must NOT increment `this.active` again upon resuming.
      await new Promise<void>((resolve) => {
        this.queue.push(resolve);
      });
    }

    try {
      return await task();
    } finally {
      const next = this.queue.shift();
      if (next) {
        next();
      } else {
        this.active -= 1;
      }
    }
  }
}

const argon2Limiter = new Argon2ConcurrencyLimiter(MAX_CONCURRENT_ARGON2, MAX_QUEUED_ARGON2);

let dummyHashPromise: Promise<string> | null = null;

/**
 * Returns a valid Argon2id hash generated with the same parameters as real user passwords.
 * Used during login when an email does not exist so timing matches real password verification.
 */
export function getDummyPasswordHash(): Promise<string> {
  if (!dummyHashPromise) {
    dummyHashPromise = argon2Limiter
      .run(() => hash('dummy-timing-guard-password', ARGON2_OPTIONS))
      .catch((err) => {
        dummyHashPromise = null;
        throw err;
      });
  }
  return dummyHashPromise;
}

export async function hashPassword(password: string): Promise<string> {
  return argon2Limiter.run(() => hash(password, ARGON2_OPTIONS));
}

export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  return argon2Limiter.run(async () => {
    try {
      return await verify(passwordHash, password);
    } catch {
      return false;
    }
  });
}

export function generateId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, '')}`;
}

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token, 'utf8').digest('hex');
}
