import fastifyCookie from '@fastify/cookie';
import Fastify, { type FastifyInstance } from 'fastify';
import { readFileSync } from 'node:fs';
import { ZodError } from 'zod';
import { type AppDb } from './db/index.js';
import { type AppEnv } from './env.js';
import { HttpError } from './lib/errors.js';
import { createGameRateLimiters } from './lib/game-routes.js';
import { isAllowedHttpOrigin } from './lib/origin.js';
import { LoginRateLimiter } from './lib/rate-limit.js';
import { runReminderTick } from './push/reminders.js';
import { PushService, type PushTransport } from './push/service.js';
import { RealtimeHub } from './realtime/hub.js';
import { registerAccountRoutes } from './routes/accounts.js';
import { registerAnalyticsRoutes } from './routes/analytics.js';
import { registerAuthRoutes } from './routes/auth.js';
import { registerBattleshipRoutes } from './routes/battleship.js';
import { registerBudgetRoutes } from './routes/budgets.js';
import { registerCategoryRoutes } from './routes/categories.js';
import { registerFinancePlusRoutes } from './routes/finance-plus.js';
import { registerGamesAttentionRoutes } from './routes/games-attention.js';
import { registerGoalRoutes } from './routes/goals.js';
import { registerGomokuRoutes } from './routes/gomoku.js';
import { registerOverviewRoutes } from './routes/overview.js';
import { registerPushRoutes } from './routes/push.js';
import { registerQuizRoutes } from './routes/quiz.js';
import { registerRecurringRoutes } from './routes/recurring.js';
import { registerSecurityRoutes } from './routes/security.js';
import { registerTogetherRoutes } from './routes/together/index.js';
import { registerTransactionRoutes } from './routes/transactions.js';
import { registerUnoRoutes } from './routes/uno.js';

export const API_VERSION = (
  JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as {
    version: string;
  }
).version;

export interface BuildAppOptions {
  env: AppEnv;
  db: AppDb;
  logger?: boolean;
  loginRateLimiter?: LoginRateLimiter;
  pushTransport?: PushTransport;
  now?: () => number;
}

export function buildApp({
  env,
  db,
  logger = env.NODE_ENV !== 'test',
  loginRateLimiter,
  pushTransport,
  now = () => Date.now(),
}: BuildAppOptions): FastifyInstance {
  const app = Fastify({
    logger: logger
      ? {
          level: env.NODE_ENV === 'production' ? 'info' : 'debug',
        }
      : false,
    trustProxy: 'loopback',
    bodyLimit: 1024 * 1024, // 1 MiB
  });

  app.register(fastifyCookie);

  // Prevent search engine indexing of any API responses
  app.addHook('onSend', async (_request, reply, payload) => {
    reply.header('X-Robots-Tag', 'noindex, nofollow');
    return payload;
  });

  // Strict Origin / CSRF protection in production for all state-changing HTTP methods
  if (env.NODE_ENV === 'production') {
    const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
    app.addHook('onRequest', async (request, reply) => {
      if (!MUTATING_METHODS.has(request.method)) return;
      if (!isAllowedHttpOrigin(request.headers, env.APP_ORIGIN)) {
        return reply.code(403).send({
          error: 'Запрещённый источник запроса',
        });
      }
    });
  }

  const limiter =
    loginRateLimiter ??
    new LoginRateLimiter({
      maxAttempts: 5,
      windowMs: 15 * 60 * 1000, // 5 attempts per 15 minutes
      now,
    });

  const globalLoginRateLimiter = new LoginRateLimiter({
    maxAttempts: 20,
    windowMs: 15 * 60 * 1000, // 20 failed logins per 15 min across all IPs/emails/passkeys
    now,
  });

  const profilePasswordRateLimiter = new LoginRateLimiter({
    maxAttempts: 5,
    windowMs: 15 * 60 * 1000, // 5 failed password checks per 15 min per user across password/email/PIN/passkey
    now,
  });

  const userPinRateLimiter = new LoginRateLimiter({
    maxAttempts: 10,
    windowMs: 15 * 60 * 1000, // 10 failed PIN checks per 15 min across all sessions of a user
    now,
  });

  const gameRateLimiters = createGameRateLimiters(now);

  const hub = new RealtimeHub(db, env, now);
  hub.attach(app);

  const push = new PushService(db, env, hub, {
    transport: pushTransport,
    now,
    logger: app.log,
  });

  app.get('/api/health', async () => {
    return {
      status: 'ok',
      version: API_VERSION,
      stage: 'mvp',
      time: new Date().toISOString(),
    };
  });

  registerAuthRoutes(app, {
    db,
    env,
    loginRateLimiter: limiter,
    globalLoginRateLimiter,
    profilePasswordRateLimiter,
    userPinRateLimiter,
    hub,
    push,
    now,
  });
  registerSecurityRoutes(app, {
    db,
    env,
    loginRateLimiter: limiter,
    globalLoginRateLimiter,
    profilePasswordRateLimiter,
    userPinRateLimiter,
    hub,
    push,
    now,
  });
  registerPushRoutes(app, { db, env, push, now });
  registerAccountRoutes(app, { db, env, hub, now });
  registerCategoryRoutes(app, { db, env, hub, now });
  registerTransactionRoutes(app, { db, env, hub, push, now });
  registerOverviewRoutes(app, { db, env, now });
  registerBudgetRoutes(app, { db, env, hub, now });
  registerFinancePlusRoutes(app, { db, env, hub, push, now });
  registerRecurringRoutes(app, { db, env, hub, push, now });
  registerGoalRoutes(app, { db, env, hub, now });
  registerAnalyticsRoutes(app, { db, env, now });
  registerGamesAttentionRoutes(app, { db, env, hub, push, rateLimiters: gameRateLimiters, now });
  registerBattleshipRoutes(app, { db, env, hub, push, rateLimiters: gameRateLimiters, now });
  registerGomokuRoutes(app, { db, env, hub, push, rateLimiters: gameRateLimiters, now });
  registerQuizRoutes(app, { db, env, hub, push, rateLimiters: gameRateLimiters, now });
  registerUnoRoutes(app, { db, env, hub, push, rateLimiters: gameRateLimiters, now });
  registerTogetherRoutes(app, { db, env, hub, push, now });

  // Background scheduler for important-date and recurring-payment Web Push reminders
  if (env.NODE_ENV !== 'test' && push.isConfigured) {
    const runTick = () => {
      void runReminderTick({ db, push, now }).catch((err) => {
        app.log.warn(
          { error: err instanceof Error ? err.message : String(err) },
          'Reminder tick failed',
        );
      });
    };
    const initialTimer = setTimeout(runTick, 30_000);
    initialTimer.unref();
    const intervalTimer = setInterval(runTick, 30 * 60_000);
    intervalTimer.unref();
    app.addHook('onClose', async () => {
      clearTimeout(initialTimer);
      clearInterval(intervalTimer);
    });
  }

  app.setNotFoundHandler(async (_request, reply) => {
    return reply.code(404).send({
      error: 'Not Found',
    });
  });

  app.setErrorHandler(async (error, _request, reply) => {
    if (error instanceof ZodError) {
      const firstIssue = error.issues[0];
      return reply.code(400).send({
        error: firstIssue?.message ?? 'Некорректные данные запроса',
        issues: error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      });
    }

    if (error instanceof HttpError) {
      if (error.retryAfterSeconds !== undefined) {
        reply.header('Retry-After', String(error.retryAfterSeconds));
        return reply.code(error.statusCode).send({
          error: error.message,
          retryAfterSeconds: error.retryAfterSeconds,
        });
      }
      return reply.code(error.statusCode).send({
        error: error.message,
      });
    }

    app.log.error(error);

    const statusCode =
      typeof error === 'object' &&
      error !== null &&
      'statusCode' in error &&
      typeof error.statusCode === 'number' &&
      error.statusCode >= 400 &&
      error.statusCode < 600
        ? error.statusCode
        : 500;

    const message = error instanceof Error ? error.message : 'Request Error';

    return reply.code(statusCode).send({
      error: statusCode === 500 ? 'Internal Server Error' : message,
    });
  });

  return app;
}
