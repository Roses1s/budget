export interface RateLimitConfig {
  maxAttempts: number;
  windowMs: number;
  /** Hard upper bound on tracked keys to protect memory under distributed brute-force. */
  maxKeys?: number;
  now?: () => number;
}

export interface RateLimitStatus {
  allowed: boolean;
  retryAfterSeconds: number;
  remaining: number;
}

/**
 * Lightweight in-memory sliding-window rate limiter (e.g. 5 failed logins per 15 min).
 */
export class LoginRateLimiter {
  private readonly attempts = new Map<string, number[]>();
  private readonly maxAttempts: number;
  private readonly windowMs: number;
  private readonly maxKeys: number;
  private readonly now: () => number;

  constructor(config: RateLimitConfig) {
    this.maxAttempts = config.maxAttempts;
    this.windowMs = config.windowMs;
    this.maxKeys = config.maxKeys ?? 5000;
    this.now = config.now ?? (() => Date.now());
  }

  private prune(key: string, currentTime: number): number[] {
    const cutoff = currentTime - this.windowMs;
    const list = this.attempts.get(key);
    if (!list) return [];
    const active = list.filter((ts) => ts > cutoff);
    if (active.length === 0) {
      this.attempts.delete(key);
    } else {
      this.attempts.set(key, active);
    }
    return active;
  }

  check(key: string): RateLimitStatus {
    const currentTime = this.now();
    const active = this.prune(key, currentTime);
    if (active.length >= this.maxAttempts) {
      const oldest = active[0] ?? currentTime;
      const retryAfterMs = Math.max(1000, oldest + this.windowMs - currentTime);
      return {
        allowed: false,
        retryAfterSeconds: Math.ceil(retryAfterMs / 1000),
        remaining: 0,
      };
    }
    return {
      allowed: true,
      retryAfterSeconds: 0,
      remaining: this.maxAttempts - active.length,
    };
  }

  recordAttempt(key: string): RateLimitStatus {
    const currentTime = this.now();
    const active = this.prune(key, currentTime);
    active.push(currentTime);
    // Re-insert so the most recently active key stays at the tail of the Map
    this.attempts.delete(key);
    this.attempts.set(key, active);

    // Opportunistic cleanup of expired keys
    if (this.attempts.size > 1000) {
      for (const existingKey of Array.from(this.attempts.keys())) {
        this.prune(existingKey, currentTime);
      }
    }

    // Hard cap: evict oldest tracked keys if a distributed flood fills the window
    while (this.attempts.size > this.maxKeys) {
      const oldestKey = this.attempts.keys().next().value;
      if (oldestKey === undefined) break;
      this.attempts.delete(oldestKey);
    }

    return this.check(key);
  }

  reset(key: string): void {
    this.attempts.delete(key);
  }
}
