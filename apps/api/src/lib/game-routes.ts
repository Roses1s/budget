/**
 * Общие серверные хелперы для мини-игр (`/api/games/*`):
 * - публичные метаданные игр, URL/теги push-уведомлений и единый broadcastSync;
 * - безопасная загрузка матча и проверка участия (без утечки passwordHash/pinHash);
 * - единые транзакционные обработчики `reaction`, `claim-wager` (HTTP 201, категория `notesAndCoupons`)
 *   и `rematch` (идемпотентный, `wager` всегда сбрасывается в `null` во всех играх).
 */
import { GAME_SHORT_TITLES, type GameSlug, type SyncEntity } from '@budget/shared';
import { and, desc, eq, inArray, ne, or } from 'drizzle-orm';
import { type preHandlerAsyncHookHandler } from 'fastify';
import { z } from 'zod';
import { type AppDb } from '../db/index.js';
import { coupons, gameMatches, type GameMatchRow } from '../db/schema.js';
import { type AppEnv } from '../env.js';
import { truncatePushText, type PushService } from '../push/service.js';
import { type RealtimeHub } from '../realtime/hub.js';
import { getPartner, loadPublicUsersMap, type PublicUser } from '../services/users.js';
import { reserveRateLimitOrThrow } from './auth-helpers.js';
import { generateId } from './crypto.js';
import { HttpError } from './errors.js';
import { pickCouponIconForWager } from './game-wager.js';
import { LoginRateLimiter } from './rate-limit.js';

export type GamePlayerRole = 'p1' | 'p2';
export type GameDbLike = Pick<AppDb, 'select' | 'insert' | 'update' | 'delete'>;
export type PublicUsersMap = Map<string, PublicUser>;

interface GameRateLimiters {
  mutations: LoginRateLimiter;
  create: LoginRateLimiter;
  reactions: LoginRateLimiter;
}

export interface GameRouteDeps {
  db: AppDb;
  env: AppEnv;
  hub?: RealtimeHub;
  push?: PushService;
  rateLimiters?: GameRateLimiters;
  now?: () => number;
}

export function createGameRateLimiters(now: () => number = () => Date.now()): GameRateLimiters {
  return {
    mutations: new LoginRateLimiter({ maxAttempts: 120, windowMs: 60_000, now }),
    create: new LoginRateLimiter({ maxAttempts: 30, windowMs: 60_000, now }),
    reactions: new LoginRateLimiter({ maxAttempts: 30, windowMs: 60_000, now }),
  };
}

const GAME_RATE_LIMIT_MESSAGE = 'Слишком много игровых запросов. Подождите немного.';
const GAME_CREATE_RATE_LIMIT_MESSAGE =
  'Слишком часто создаёте партии или вопросы. Подождите немного.';
const GAME_REACTION_RATE_LIMIT_MESSAGE = 'Слишком много реакций подряд. Подождите немного.';

export function resolveGameRateLimitHooks(deps: Pick<GameRouteDeps, 'rateLimiters' | 'now'>): {
  limitMutation: preHandlerAsyncHookHandler;
  limitCreate: preHandlerAsyncHookHandler;
  limitReaction: preHandlerAsyncHookHandler;
} {
  const limiters = deps.rateLimiters ?? createGameRateLimiters(deps.now);
  const limitMutation: preHandlerAsyncHookHandler = async (request) => {
    reserveRateLimitOrThrow(
      limiters.mutations,
      `u:${request.currentUser.id}`,
      GAME_RATE_LIMIT_MESSAGE,
    );
  };
  const limitCreate: preHandlerAsyncHookHandler = async (request) => {
    const key = `u:${request.currentUser.id}`;
    const mutRes = reserveRateLimitOrThrow(limiters.mutations, key, GAME_RATE_LIMIT_MESSAGE);
    try {
      reserveRateLimitOrThrow(limiters.create, key, GAME_CREATE_RATE_LIMIT_MESSAGE);
    } catch (err) {
      mutRes.release();
      throw err;
    }
  };
  const limitReaction: preHandlerAsyncHookHandler = async (request) => {
    const key = `u:${request.currentUser.id}`;
    const mutRes = reserveRateLimitOrThrow(limiters.mutations, key, GAME_RATE_LIMIT_MESSAGE);
    try {
      reserveRateLimitOrThrow(limiters.reactions, key, GAME_REACTION_RATE_LIMIT_MESSAGE);
    } catch (err) {
      mutRes.release();
      throw err;
    }
  };
  return { limitMutation, limitCreate, limitReaction };
}

interface GameMeta {
  id: GameSlug;
  title: string;
  routePrefix: string;
  urlBase: string;
  couponDescription: string;
  couponPushTitle: string;
  notFoundMessage: string;
  forbiddenMessage: string;
}

export const GAME_META: Record<GameSlug, GameMeta> = {
  battleship: {
    id: 'battleship',
    title: GAME_SHORT_TITLES.battleship,
    routePrefix: '/api/games/battleship',
    urlBase: '/games/battleship',
    couponDescription: 'Выигрыш в «Морском бое»',
    couponPushTitle: 'Купон за победу в «Морском бое»',
    notFoundMessage: 'Матч не найден',
    forbiddenMessage: 'Вы не участвуете в этом матче',
  },
  'uno-deluxe': {
    id: 'uno-deluxe',
    title: GAME_SHORT_TITLES['uno-deluxe'],
    routePrefix: '/api/games/uno-deluxe',
    urlBase: '/games/uno-deluxe',
    couponDescription: 'Выиграно в «УНО»',
    couponPushTitle: 'Купон за победу в «УНО»',
    notFoundMessage: 'Партия УНО не найдена',
    forbiddenMessage: 'Вы не участвуете в этом матче',
  },
  gomoku: {
    id: 'gomoku',
    title: GAME_SHORT_TITLES.gomoku,
    routePrefix: '/api/games/gomoku',
    urlBase: '/games/gomoku',
    couponDescription: 'Выиграно в «5 в ряд»',
    couponPushTitle: 'Купон за победу в «5 в ряд»',
    notFoundMessage: 'Партия не найдена',
    forbiddenMessage: 'Нет доступа к этой партии',
  },
  quiz: {
    id: 'quiz',
    title: GAME_SHORT_TITLES.quiz,
    routePrefix: '/api/games/quiz',
    urlBase: '/games/quiz',
    couponDescription: 'Выиграно в «Викторине»',
    couponPushTitle: 'Купон за победу в «Викторине»',
    notFoundMessage: 'Раунд викторины не найден',
    forbiddenMessage: 'Нет доступа к этой викторине',
  },
};

export const gameIdParamSchema = z.object({
  id: z.string().min(1).max(128),
});

export { loadPublicUsersMap };

export function otherGameRole(role: GamePlayerRole): GamePlayerRole {
  return role === 'p1' ? 'p2' : 'p1';
}

export function getGameRole(row: GameMatchRow, userId: string): GamePlayerRole | null {
  if (row.player1Id === userId) return 'p1';
  if (row.player2Id === userId) return 'p2';
  return null;
}

export function resolveWinnerUserId(row: GameMatchRow): string | null {
  if (row.winnerRole === 'p1') return row.player1Id;
  if (row.winnerRole === 'p2') return row.player2Id;
  return null;
}

function gameMatchUrl(slug: GameSlug, matchId: string): string {
  return `${GAME_META[slug].urlBase}?match=${matchId}`;
}

function gameMatchTag(slug: GameSlug, matchId: string, suffix?: string): string {
  return suffix ? `game:${slug}:${suffix}:${matchId}` : `game:${slug}:${matchId}`;
}

function loadGameMatch(conn: Pick<AppDb, 'select'>, slug: GameSlug, matchId: string): GameMatchRow {
  const row = conn
    .select()
    .from(gameMatches)
    .where(and(eq(gameMatches.id, matchId), eq(gameMatches.gameId, slug)))
    .get();
  if (!row) {
    throw new HttpError(404, GAME_META[slug].notFoundMessage);
  }
  return row;
}

export function assertGameParticipant(
  slug: GameSlug,
  row: GameMatchRow,
  userId: string,
): GamePlayerRole {
  const role = getGameRole(row, userId);
  if (!role) {
    throw new HttpError(403, GAME_META[slug].forbiddenMessage);
  }
  return role;
}

export function loadParticipantGameMatch(
  conn: Pick<AppDb, 'select'>,
  slug: GameSlug,
  matchId: string,
  userId: string,
): { row: GameMatchRow; role: GamePlayerRole } {
  const row = loadGameMatch(conn, slug, matchId);
  const role = assertGameParticipant(slug, row, userId);
  return { row, role };
}

export function loadUserGameMatches(
  conn: Pick<AppDb, 'select'>,
  slug: GameSlug,
  userId: string,
): GameMatchRow[] {
  return conn
    .select()
    .from(gameMatches)
    .where(
      and(
        eq(gameMatches.gameId, slug),
        ne(gameMatches.status, 'abandoned'),
        or(eq(gameMatches.player1Id, userId), eq(gameMatches.player2Id, userId)),
      ),
    )
    .orderBy(desc(gameMatches.updatedAt))
    .all();
}

export function requireGamePartnerId(
  conn: Pick<AppDb, 'select'>,
  userId: string,
  message = 'Партнёр ещё не создан в приложении',
): string {
  const partner = getPartner(conn, userId);
  if (!partner) {
    throw new HttpError(400, message);
  }
  return partner.id;
}

export function assertNoActivePvpMatch(
  conn: Pick<AppDb, 'select'>,
  slug: GameSlug,
  message = 'Уже есть активная партия вдвоём — сначала завершите её',
): void {
  const existing = conn
    .select({ id: gameMatches.id })
    .from(gameMatches)
    .where(
      and(
        eq(gameMatches.gameId, slug),
        eq(gameMatches.mode, 'pvp'),
        inArray(gameMatches.status, ['setup', 'playing']),
      ),
    )
    .get();
  if (existing) {
    throw new HttpError(409, message);
  }
}

export function broadcastGameSync(
  hub: RealtimeHub | undefined,
  params: {
    actorId: string;
    mode: string;
    finished?: boolean;
    extraEntities?: SyncEntity[];
  },
): void {
  if (!hub) return;
  const entities: SyncEntity[] = ['games'];
  if (params.finished) entities.push('analytics');
  if (params.extraEntities) entities.push(...params.extraEntities);
  hub.broadcastSync({
    entities,
    actorId: params.actorId,
    onlyUserId: params.mode === 'pvp' ? undefined : params.actorId,
  });
}

export function notifyGamePartner(
  push: PushService | undefined,
  params: {
    actorId: string;
    slug: GameSlug;
    matchId: string;
    title?: string;
    body: string;
    tagSuffix?: string;
  },
): void {
  push?.notifyPartner({
    actorId: params.actorId,
    category: 'games',
    title: params.title ?? GAME_META[params.slug].title,
    body: params.body,
    url: gameMatchUrl(params.slug, params.matchId),
    tag: gameMatchTag(params.slug, params.matchId, params.tagSuffix),
  });
}

export function createReactionPushCooldown(cooldownMs: number) {
  const lastBySender = new Map<string, number>();
  return (matchId: string, userId: string, ts: number): boolean => {
    const key = `${matchId}:${userId}`;
    const prev = lastBySender.get(key);
    if (prev !== undefined && ts - prev < cooldownMs) return false;
    lastBySender.delete(key);
    if (lastBySender.size >= 200) {
      const cutoff = ts - cooldownMs;
      for (const [entryKey, entryTs] of lastBySender) {
        if (entryTs <= cutoff) {
          lastBySender.delete(entryKey);
        }
      }
      while (lastBySender.size >= 200) {
        const oldestKey = lastBySender.keys().next().value;
        if (oldestKey === undefined) break;
        lastBySender.delete(oldestKey);
      }
    }
    lastBySender.set(key, ts);
    return true;
  };
}

export function executeGameReaction<TState>(params: {
  db: AppDb;
  hub?: RealtimeHub;
  push?: PushService;
  slug: GameSlug;
  matchId: string;
  userId: string;
  actorName: string;
  text: string;
  timestamp: number;
  requirePvp?: boolean;
  parseState: (row: GameMatchRow) => TState;
  setReaction: (state: TState, role: GamePlayerRole, text: string, ts: number) => void;
  pushOnPvp?: {
    canSend: (matchId: string, userId: string, ts: number) => boolean;
  };
}): GameMatchRow {
  const {
    db,
    hub,
    push,
    slug,
    matchId,
    userId,
    actorName,
    text,
    timestamp,
    requirePvp = true,
    parseState,
    setReaction,
    pushOnPvp,
  } = params;

  const updated = db.transaction((tx) => {
    const { row, role } = loadParticipantGameMatch(tx, slug, matchId, userId);
    if (requirePvp && row.mode !== 'pvp') {
      throw new HttpError(400, 'Реакции доступны только в игре с партнёром');
    }
    if (row.status === 'abandoned') {
      throw new HttpError(409, 'Нельзя отправлять реакции в отменённую партию');
    }

    const state = parseState(row);
    setReaction(state, role, text, timestamp);
    const nextJson = JSON.stringify(state);

    // Preserve row.updatedAt so reactions never reset turn waiting timers, nudge cooldown,
    // recentMatches ordering, or fire false "your turn" live toasts.
    tx.update(gameMatches).set({ stateJson: nextJson }).where(eq(gameMatches.id, row.id)).run();

    return { ...row, stateJson: nextJson };
  });

  broadcastGameSync(hub, { actorId: userId, mode: updated.mode });

  if (updated.mode === 'pvp' && pushOnPvp && pushOnPvp.canSend(updated.id, userId, timestamp)) {
    notifyGamePartner(push, {
      actorId: userId,
      slug,
      matchId: updated.id,
      body: `${actorName}: «${truncatePushText(text, 80)}»`,
      tagSuffix: 'reaction',
    });
  }

  return updated;
}

interface WagerableGameState {
  wager?: string | null;
  /** Read-only compatibility for legacy Battleship `state_json` rows. */
  wagerClaimed?: boolean;
  wagerCouponId?: string | null;
}

export function executeClaimGameWager<TState extends WagerableGameState>(params: {
  db: AppDb;
  hub?: RealtimeHub;
  push?: PushService;
  slug: GameSlug;
  matchId: string;
  userId: string;
  actorName: string;
  timestamp: number;
  parseState: (row: GameMatchRow) => TState;
}): { updatedRow: GameMatchRow; couponId: string } {
  const { db, hub, push, slug, matchId, userId, actorName, timestamp, parseState } = params;
  const meta = GAME_META[slug];
  const couponId = generateId('cpn');

  const { updatedRow, wagerTitle } = db.transaction((tx) => {
    const { row, role } = loadParticipantGameMatch(tx, slug, matchId, userId);

    if (row.mode !== 'pvp') {
      throw new HttpError(400, 'Желания доступны только в партиях вдвоём');
    }
    if (row.status !== 'finished') {
      throw new HttpError(409, 'Забрать купон можно только после завершения партии');
    }
    if (row.winnerRole !== role) {
      throw new HttpError(403, 'Забрать купон может только победитель партии');
    }

    const loserId = role === 'p1' ? row.player2Id : row.player1Id;
    if (!loserId) {
      throw new HttpError(400, 'Не удалось определить соперника');
    }

    const state = parseState(row);
    const title = state.wager?.trim() ?? '';
    if (!title) {
      throw new HttpError(400, 'Эта партия была без желания на кону');
    }
    if (state.wagerCouponId || state.wagerClaimed) {
      throw new HttpError(409, 'Купон за эту партию уже получен');
    }

    tx.insert(coupons)
      .values({
        id: couponId,
        title,
        description: meta.couponDescription,
        icon: pickCouponIconForWager(title),
        fromUserId: loserId,
        toUserId: userId,
        status: 'active',
        redeemedAt: null,
        fulfilledAt: null,
        createdAt: timestamp,
        updatedAt: timestamp,
      })
      .run();

    state.wagerCouponId = couponId;

    const nextJson = JSON.stringify(state);
    // Preserve row.updatedAt so claiming a wager does not reorder old matches.
    tx.update(gameMatches).set({ stateJson: nextJson }).where(eq(gameMatches.id, row.id)).run();

    return {
      updatedRow: { ...row, stateJson: nextJson },
      wagerTitle: title,
    };
  });

  hub?.broadcastSync({
    entities: ['games', 'together'],
    actorId: userId,
  });

  push?.notifyPartner({
    actorId: userId,
    category: 'notesAndCoupons',
    title: meta.couponPushTitle,
    body: `${actorName} забрал(а) желание: «${truncatePushText(wagerTitle, 70)}»`,
    url: '/together?tab=coupons',
    tag: `coupon:${couponId}`,
  });

  return { updatedRow, couponId };
}

interface RematchableGameState {
  rematchMatchId?: string | null;
  wager?: string | null;
}

/**
 * Idempotent rematch helper shared across all rematch-capable games.
 * Enforces `wager: null` at runtime (confirmed policy: wagers are never automatically carried over
 * into a rematch) and prevents creating a second active PvP match when `enforceSingleActivePvp`
 * is enabled (default `true`). A linked playing/finished rematch is reused; an abandoned linked
 * rematch is replaced on retry.
 */
export function executeGameRematch<TState extends RematchableGameState>(params: {
  db: AppDb;
  hub?: RealtimeHub;
  push?: PushService;
  slug: GameSlug;
  matchId: string;
  userId: string;
  actorName: string;
  timestamp: number;
  allowAbandoned?: boolean;
  enforceSingleActivePvp?: boolean;
  parseState: (row: GameMatchRow) => TState;
  createRematchRow: (
    tx: GameDbLike,
    ctx: { prevRow: GameMatchRow; prevState: TState; role: GamePlayerRole; timestamp: number },
  ) => GameMatchRow;
  pushTitle?: string;
  pushBody?: string | ((match: GameMatchRow) => string);
}): { match: GameMatchRow; createdNew: boolean } {
  const {
    db,
    hub,
    push,
    slug,
    matchId,
    userId,
    actorName,
    timestamp,
    allowAbandoned = false,
    enforceSingleActivePvp = true,
    parseState,
    createRematchRow,
    pushTitle,
    pushBody,
  } = params;
  const meta = GAME_META[slug];

  const result = db.transaction((tx) => {
    const { row, role } = loadParticipantGameMatch(tx, slug, matchId, userId);

    const allowedStatuses = allowAbandoned ? ['finished', 'abandoned'] : ['finished'];
    if (!allowedStatuses.includes(row.status)) {
      throw new HttpError(409, 'Реванш доступен только после завершения партии');
    }

    const prevState = parseState(row);
    if (prevState.rematchMatchId) {
      const existing = tx
        .select()
        .from(gameMatches)
        .where(and(eq(gameMatches.id, prevState.rematchMatchId), eq(gameMatches.gameId, slug)))
        .get();
      if (existing && existing.status !== 'abandoned' && getGameRole(existing, userId)) {
        return { match: existing, createdNew: false, mode: row.mode };
      }
    }

    if (enforceSingleActivePvp && row.mode === 'pvp') {
      assertNoActivePvpMatch(tx, slug);
    }

    const created = createRematchRow(tx, { prevRow: row, prevState, role, timestamp });
    const createdState = parseState(created);
    if (createdState.wager !== null) {
      throw new Error(`Rematch for ${slug} must reset wager to null`);
    }

    prevState.rematchMatchId = created.id;
    // Preserve previous match's updatedAt so opening a rematch does not bump it in history lists.
    tx.update(gameMatches)
      .set({ stateJson: JSON.stringify(prevState) })
      .where(eq(gameMatches.id, row.id))
      .run();

    return { match: created, createdNew: true, mode: row.mode };
  });

  if (result.createdNew) {
    broadcastGameSync(hub, { actorId: userId, mode: result.mode });
    if (result.mode === 'pvp') {
      notifyGamePartner(push, {
        actorId: userId,
        slug,
        matchId: result.match.id,
        title: pushTitle ?? `${meta.title} · реванш`,
        body:
          typeof pushBody === 'function'
            ? pushBody(result.match)
            : (pushBody ?? `${actorName} предлагает реванш!`),
      });
    }
  }

  return { match: result.match, createdNew: result.createdNew };
}
