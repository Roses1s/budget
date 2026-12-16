import {
  deletePushSubscriptionSchema,
  pushSubscriptionInputSchema,
  updatePushPreferencesSchema,
  type PushStateResponse,
} from '@budget/shared';
import { type FastifyInstance } from 'fastify';
import { type AppDb } from '../db/index.js';
import { type AppEnv } from '../env.js';
import { HttpError } from '../lib/errors.js';
import { createRequireAuth } from '../plugins/auth.js';
import { type PushService } from '../push/service.js';

export interface PushRouteDeps {
  db: AppDb;
  env: AppEnv;
  push: PushService;
  now?: () => number;
}

const TEST_PUSH_COOLDOWN_MS = 5_000;

export function registerPushRoutes(
  app: FastifyInstance,
  { db, env, push, now = () => Date.now() }: PushRouteDeps,
): void {
  const requireAuth = createRequireAuth(db, env, now);
  const lastTestPushByUser = new Map<string, number>();

  app.get(
    '/api/push/state',
    { preHandler: [requireAuth] },
    async (request): Promise<PushStateResponse> => {
      const userId = request.currentUser.id;
      const sessionId = request.sessionId;
      return {
        configured: push.isConfigured,
        vapidPublicKey: push.getPublicKey(),
        preferences: push.getPreferences(userId),
        subscriptions: push.listSubscriptions(userId, sessionId),
      };
    },
  );

  app.post('/api/push/subscriptions', { preHandler: [requireAuth] }, async (request, reply) => {
    const input = pushSubscriptionInputSchema.parse(request.body);
    const userId = request.currentUser.id;
    const sessionId = request.sessionId;
    const userAgent =
      typeof request.headers['user-agent'] === 'string' ? request.headers['user-agent'] : '';

    const subscription = push.upsertSubscription(userId, sessionId, input, userAgent);
    return reply.code(201).send({ subscription });
  });

  app.delete('/api/push/subscriptions', { preHandler: [requireAuth] }, async (request) => {
    const input = deletePushSubscriptionSchema.parse(request.body);
    const userId = request.currentUser.id;
    const deleted = push.deleteSubscription(userId, input);
    return { ok: true, deleted };
  });

  app.patch('/api/push/preferences', { preHandler: [requireAuth] }, async (request) => {
    const patch = updatePushPreferencesSchema.parse(request.body);
    const userId = request.currentUser.id;
    const preferences = push.updatePreferences(userId, patch);
    return { preferences };
  });

  app.post('/api/push/test', { preHandler: [requireAuth] }, async (request) => {
    const userId = request.currentUser.id;
    const ts = now();
    const lastTs = lastTestPushByUser.get(userId) ?? 0;
    if (ts - lastTs < TEST_PUSH_COOLDOWN_MS) {
      throw new HttpError(429, 'Подождите пару секунд перед повторной проверкой');
    }
    lastTestPushByUser.set(userId, ts);

    return push.sendTestPush(userId);
  });
}
