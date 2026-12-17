/**
 * Точка входа маршрутов раздела «Вместе» (`/api/together/*`).
 */
import { type FastifyInstance } from 'fastify';
import { createRequireAuth } from '../../plugins/auth.js';
import { registerTogetherCoreRoutes } from './core.js';
import { registerTogetherCouponsRoutes } from './coupons.js';
import { registerTogetherIdeasRoutes } from './ideas.js';
import { type TogetherRouteContext, type TogetherRouteDeps } from './shared.js';
import { registerTogetherWishlistRoutes } from './wishlist.js';

export type { TogetherRouteDeps };

export function registerTogetherRoutes(app: FastifyInstance, deps: TogetherRouteDeps): void {
  const { db, env, hub, push, now = () => Date.now() } = deps;
  const ctx: TogetherRouteContext = {
    db,
    push,
    now,
    requireAuth: createRequireAuth(db, env, now),
    broadcast: (actorId: string) => {
      hub?.broadcastSync({
        entities: ['together'],
        actorId,
      });
    },
  };

  registerTogetherCoreRoutes(app, ctx);
  registerTogetherWishlistRoutes(app, ctx);
  registerTogetherIdeasRoutes(app, ctx);
  registerTogetherCouponsRoutes(app, ctx);
}
