/**
 * Единые эндпоинты лобби мини-игр:
 * - `GET /api/games/attention` — бейджи ожидания, «Ждут твоего хода», «Ждёте партнёра» и «Незабранные призы».
 * - `GET /api/games/overview` — общий PvP-счёт пары (всё время, текущий месяц, серия побед, по играм).
 * - `GET /api/games/history` — лента завершённых партий с фильтрами, Кубок месяца, рекорды и 12 достижений.
 * - `POST /api/games/:slug/matches/:id/nudge` — мягкое напоминание о ходе партнёру (cooldown 3 ч + тихие часы).
 */
import {
  GAME_SHORT_TITLES,
  GAME_SLUGS,
  GAMES_NUDGE_COOLDOWN_MS,
  gamesHistoryQuerySchema,
  type GameBotCleanupResponse,
  type GameHistoryOutcome,
  type GameNudgeResponse,
  type GameOverviewPerGameDto,
  type GamesAttentionItem,
  type GamesAttentionResponse,
  type GamesOverviewResponse,
  type GameSlug,
  type GamesUnclaimedPrizeItem,
  type GamesWaitingItem,
} from '@budget/shared';
import { and, desc, eq, inArray, ne, or, sql } from 'drizzle-orm';
import { type FastifyInstance } from 'fastify';
import { z } from 'zod';
import { gameMatches } from '../db/schema.js';
import { currentMoscowMonth } from '../lib/date.js';
import { HttpError } from '../lib/errors.js';
import {
  GAME_META,
  loadParticipantGameMatch,
  notifyGamePartner,
  resolveGameRateLimitHooks,
  type GameRouteDeps,
} from '../lib/game-routes.js';
import { parseGameStateJson } from '../lib/game-wager.js';
import { createRequireAuth } from '../plugins/auth.js';
import {
  applyOutcomeToCounters,
  buildGamesHistory,
  compareMatchesByFinishedDesc,
  computeCurrentPvpStreak,
  evaluateActiveMatchTurn,
  extractEffectiveLastNudgeAt,
  extractMatchWager,
  isKnownGameSlug,
  isMatchWagerClaimed,
  isNudgeQuietHours,
  isQuizSyncState,
  parseRawGameState,
  resolvePvpOutcome,
  type RawGameState,
} from '../services/games/lobby-stats.js';
import { getPartner, loadPublicUsersMap } from '../services/users.js';

function formatCooldownHint(remainingMs: number): string {
  const totalMin = Math.max(1, Math.ceil(remainingMs / 60_000));
  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  if (hours > 0 && mins > 0) return `${hours} ч ${mins} мин`;
  if (hours > 0) return `${hours} ч`;
  return `${mins} мин`;
}

const gameSlugParamSchema = z.object({
  slug: z.enum(GAME_SLUGS),
});

const gameNudgeParamSchema = z.object({
  slug: z.enum(GAME_SLUGS),
  id: z.string().min(1).max(128),
});

export function registerGamesAttentionRoutes(app: FastifyInstance, deps: GameRouteDeps): void {
  const { db, env, hub, push } = deps;
  const now = deps.now ?? (() => Date.now());
  const requireAuth = createRequireAuth(db, env, now);
  const { limitMutation } = resolveGameRateLimitHooks({
    rateLimiters: deps.rateLimiters,
    now,
  });

  app.get('/api/games/attention', { preHandler: [requireAuth] }, async (request) => {
    const userId = request.currentUser.id;
    const ts = now();
    const usersMap = loadPublicUsersMap(db);

    const activeRows = db
      .select()
      .from(gameMatches)
      .where(
        and(
          inArray(gameMatches.status, ['setup', 'playing']),
          or(eq(gameMatches.player1Id, userId), eq(gameMatches.player2Id, userId)),
        ),
      )
      .orderBy(desc(gameMatches.updatedAt))
      .all();

    const byGame: Record<GameSlug, number> = {
      battleship: 0,
      gomoku: 0,
      quiz: 0,
      'uno-deluxe': 0,
    };

    const pvpPendingItems: GamesAttentionItem[] = [];
    const anyPendingItems: GamesAttentionItem[] = [];
    const waitingItems: GamesWaitingItem[] = [];

    for (const row of activeRows) {
      if (!isKnownGameSlug(row.gameId)) continue;
      const myRole: 'p1' | 'p2' = row.player1Id === userId ? 'p1' : 'p2';
      const state = parseRawGameState(row.stateJson);
      const wager = extractMatchWager(state);
      const turn = evaluateActiveMatchTurn(row, myRole, state);
      const oppId = row.mode === 'pvp' ? (myRole === 'p1' ? row.player2Id : row.player1Id) : null;
      const oppName = oppId ? (usersMap.get(oppId)?.name ?? null) : null;

      if (turn.needsMyAction) {
        byGame[row.gameId] += 1;
        const item: GamesAttentionItem = {
          gameId: row.gameId,
          gameTitle: GAME_SHORT_TITLES[row.gameId],
          matchId: row.id,
          isPvp: row.mode === 'pvp',
          opponentName: oppName,
          actionLabel: turn.myActionLabel,
          wager,
          updatedAt: row.updatedAt,
        };
        anyPendingItems.push(item);
        if (row.mode === 'pvp') {
          pvpPendingItems.push(item);
        }
      } else if (row.mode === 'pvp' && turn.waitingForPartner) {
        const lastNudgeAt = extractEffectiveLastNudgeAt(state, row.updatedAt);
        const nextNudgeAt =
          lastNudgeAt !== null && lastNudgeAt + GAMES_NUDGE_COOLDOWN_MS > ts
            ? lastNudgeAt + GAMES_NUDGE_COOLDOWN_MS
            : null;
        waitingItems.push({
          gameId: row.gameId,
          gameTitle: GAME_SHORT_TITLES[row.gameId],
          matchId: row.id,
          opponentName: oppName ?? 'Партнёр',
          statusLabel: turn.waitingLabel,
          wager,
          updatedAt: row.updatedAt,
          lastNudgeAt,
          nextNudgeAt,
        });
      }
    }

    const wonPvpRows = db
      .select({
        id: gameMatches.id,
        gameId: gameMatches.gameId,
        player1Id: gameMatches.player1Id,
        player2Id: gameMatches.player2Id,
        stateJson: gameMatches.stateJson,
        finishedAt: gameMatches.finishedAt,
        updatedAt: gameMatches.updatedAt,
      })
      .from(gameMatches)
      .where(
        and(
          eq(gameMatches.mode, 'pvp'),
          eq(gameMatches.status, 'finished'),
          or(
            and(eq(gameMatches.player1Id, userId), eq(gameMatches.winnerRole, 'p1')),
            and(eq(gameMatches.player2Id, userId), eq(gameMatches.winnerRole, 'p2')),
          ),
          sql`CASE WHEN json_valid(${gameMatches.stateJson}) THEN length(trim(COALESCE(json_extract(${gameMatches.stateJson}, '$.wager'), ''))) > 0 ELSE 0 END`,
          sql`CASE WHEN json_valid(${gameMatches.stateJson}) THEN COALESCE(json_extract(${gameMatches.stateJson}, '$.wagerCouponId'), '') = '' AND COALESCE(json_extract(${gameMatches.stateJson}, '$.wagerClaimed'), 0) = 0 ELSE 0 END`,
        ),
      )
      .orderBy(desc(gameMatches.finishedAt), desc(gameMatches.updatedAt))
      .limit(200)
      .all();

    const unclaimedPrizes: GamesUnclaimedPrizeItem[] = [];
    for (const row of wonPvpRows) {
      if (!isKnownGameSlug(row.gameId)) continue;
      const state = parseRawGameState(row.stateJson);
      const wager = extractMatchWager(state);
      if (!wager || isMatchWagerClaimed(state)) continue;
      const oppId = row.player1Id === userId ? row.player2Id : row.player1Id;
      unclaimedPrizes.push({
        gameId: row.gameId,
        gameTitle: GAME_SHORT_TITLES[row.gameId],
        matchId: row.id,
        opponentName: (oppId ? usersMap.get(oppId)?.name : null) ?? 'Партнёр',
        wager,
        finishedAt: row.finishedAt ?? row.updatedAt,
      });
      if (unclaimedPrizes.length >= 20) break;
    }

    const pendingCount = byGame.battleship + byGame.gomoku + byGame.quiz + byGame['uno-deluxe'];
    const pvpPendingIds = new Set(pvpPendingItems.map((item) => item.matchId));
    const orderedItems = [
      ...pvpPendingItems,
      ...anyPendingItems.filter((item) => !pvpPendingIds.has(item.matchId)),
    ];
    const response: GamesAttentionResponse = {
      pendingCount,
      byGame,
      pendingItem: orderedItems[0] ?? null,
      pendingItems: orderedItems,
      waitingItems,
      unclaimedPrizes,
    };
    return response;
  });

  app.get('/api/games/overview', { preHandler: [requireAuth] }, async (request) => {
    const userId = request.currentUser.id;
    const partner = getPartner(db, userId);

    const finishedPvpRows = db
      .select({
        id: gameMatches.id,
        gameId: gameMatches.gameId,
        player1Id: gameMatches.player1Id,
        winnerRole: gameMatches.winnerRole,
        quizStateJson: sql<
          string | null
        >`CASE WHEN ${gameMatches.gameId} = 'quiz' THEN ${gameMatches.stateJson} ELSE NULL END`,
        finishedAt: gameMatches.finishedAt,
        updatedAt: gameMatches.updatedAt,
      })
      .from(gameMatches)
      .where(
        and(
          eq(gameMatches.mode, 'pvp'),
          eq(gameMatches.status, 'finished'),
          or(eq(gameMatches.player1Id, userId), eq(gameMatches.player2Id, userId)),
        ),
      )
      .all()
      .sort(compareMatchesByFinishedDesc);

    const byGame = {} as Record<GameSlug, GameOverviewPerGameDto>;
    for (const slug of GAME_SLUGS) {
      byGame[slug] = {
        gameId: slug,
        myWins: 0,
        partnerWins: 0,
        draws: 0,
        totalFinished: 0,
      };
    }

    const thisMonthKey = currentMoscowMonth(now()); // YYYY-MM
    const allTime = { myWins: 0, partnerWins: 0, draws: 0, total: 0 };
    const thisMonth = { myWins: 0, partnerWins: 0, draws: 0, total: 0 };
    const outcomesDesc: GameHistoryOutcome[] = [];

    for (const row of finishedPvpRows) {
      if (!isKnownGameSlug(row.gameId)) continue;
      const isSync =
        row.quizStateJson !== null &&
        isQuizSyncState(row.gameId, parseRawGameState(row.quizStateJson));
      const outcome = resolvePvpOutcome(row.player1Id, row.winnerRole, userId, isSync);
      outcomesDesc.push(outcome);

      const bucket = byGame[row.gameId];
      bucket.totalFinished += 1;
      allTime.total += 1;
      applyOutcomeToCounters(bucket, outcome);
      applyOutcomeToCounters(allTime, outcome);

      const ts = row.finishedAt ?? row.updatedAt;
      if (currentMoscowMonth(ts) === thisMonthKey) {
        thisMonth.total += 1;
        applyOutcomeToCounters(thisMonth, outcome);
      }
    }

    const streak = computeCurrentPvpStreak(outcomesDesc);

    const response: GamesOverviewResponse = {
      myName: request.currentUser.name,
      partnerName: partner?.name ?? null,
      allTime,
      thisMonth,
      currentStreak: streak
        ? {
            leader: streak.by,
            name: streak.by === 'me' ? request.currentUser.name : (partner?.name ?? 'Партнёр'),
            count: streak.count,
          }
        : null,
      byGame,
    };

    return response;
  });

  app.get('/api/games/history', { preHandler: [requireAuth] }, async (request) => {
    const userId = request.currentUser.id;
    const query = gamesHistoryQuerySchema.parse(request.query);
    const partner = getPartner(db, userId);

    const rows = db
      .select({
        id: gameMatches.id,
        gameId: gameMatches.gameId,
        player1Id: gameMatches.player1Id,
        winnerRole: gameMatches.winnerRole,
        stateJson: gameMatches.stateJson,
        finishedAt: gameMatches.finishedAt,
        updatedAt: gameMatches.updatedAt,
      })
      .from(gameMatches)
      .where(
        and(
          eq(gameMatches.mode, 'pvp'),
          eq(gameMatches.status, 'finished'),
          or(eq(gameMatches.player1Id, userId), eq(gameMatches.player2Id, userId)),
        ),
      )
      .all();

    return buildGamesHistory({
      rows,
      userId,
      myName: request.currentUser.name,
      partnerName: partner?.name ?? null,
      nowMs: now(),
      filterGame: query.game,
      wagerOnly: query.wagerOnly,
      recentLimit: query.limit,
    });
  });

  app.post(
    '/api/games/:slug/matches/:id/nudge',
    { preHandler: [requireAuth, limitMutation] },
    async (request) => {
      const parsedParams = gameNudgeParamSchema.safeParse(request.params);
      if (!parsedParams.success) {
        throw new HttpError(404, 'Партия не найдена');
      }
      const { slug, id: matchId } = parsedParams.data;

      const userId = request.currentUser.id;
      const actorName = request.currentUser.name;
      const ts = now();

      const result = db.transaction((tx): GameNudgeResponse & { shouldPush: boolean } => {
        const { row, role } = loadParticipantGameMatch(tx, slug, matchId, userId);

        if (row.mode !== 'pvp') {
          throw new HttpError(400, 'Напомнить можно только в партии вдвоём');
        }
        if (row.status !== 'setup' && row.status !== 'playing') {
          throw new HttpError(409, 'Эта партия уже завершена');
        }

        const state = parseGameStateJson<RawGameState>(row.stateJson, GAME_META[slug].title);
        const turn = evaluateActiveMatchTurn(row, role, state);
        if (!turn.waitingForPartner) {
          throw new HttpError(409, 'Сейчас ваш ход — напоминать не нужно');
        }

        const effectiveLast = extractEffectiveLastNudgeAt(state, row.updatedAt);
        if (effectiveLast !== null && ts - effectiveLast < GAMES_NUDGE_COOLDOWN_MS) {
          const remaining = GAMES_NUDGE_COOLDOWN_MS - (ts - effectiveLast);
          throw new HttpError(
            429,
            `Напоминание уже отправлялось недавно — можно снова через ${formatCooldownHint(remaining)}`,
            Math.max(1, Math.ceil(remaining / 1000)),
          );
        }

        if (isNudgeQuietHours(ts)) {
          return {
            ok: true,
            sent: false,
            reason: 'quiet_hours',
            lastNudgeAt: effectiveLast,
            nextNudgeAt: null,
            shouldPush: false,
          };
        }

        if (!push?.isConfigured) {
          return {
            ok: true,
            sent: false,
            reason: 'push_disabled',
            lastNudgeAt: effectiveLast,
            nextNudgeAt: null,
            shouldPush: false,
          };
        }

        const partnerId = role === 'p1' ? row.player2Id : row.player1Id;
        if (partnerId && hub?.isUserActivelyViewing(partnerId)) {
          return {
            ok: true,
            sent: false,
            reason: 'partner_online',
            lastNudgeAt: effectiveLast,
            nextNudgeAt: null,
            shouldPush: false,
          };
        }

        const blockReason = partnerId
          ? push.getUserDeliveryBlockReason(partnerId, 'games')
          : 'no_subscription';
        if (blockReason) {
          return {
            ok: true,
            sent: false,
            reason: blockReason,
            lastNudgeAt: effectiveLast,
            nextNudgeAt: null,
            shouldPush: false,
          };
        }

        // Preserve row.updatedAt so the partner's waiting duration stays accurate.
        const nextState = { ...state, lastNudgeAt: ts };
        tx.update(gameMatches)
          .set({ stateJson: JSON.stringify(nextState) })
          .where(eq(gameMatches.id, row.id))
          .run();

        return {
          ok: true,
          sent: true,
          lastNudgeAt: ts,
          nextNudgeAt: ts + GAMES_NUDGE_COOLDOWN_MS,
          shouldPush: true,
        };
      });

      if (result.shouldPush) {
        notifyGamePartner(push, {
          actorId: userId,
          slug,
          matchId,
          title: `${GAME_META[slug].title} — ждёт ход`,
          body: `${actorName} ждёт твой ход в «${GAME_META[slug].title}»`,
          tagSuffix: 'nudge',
        });
        hub?.broadcastSync({
          entities: ['games'],
          actorId: userId,
          onlyUserId: userId,
        });
      }

      const payload: GameNudgeResponse = {
        ok: true,
        sent: result.sent,
        ...(result.reason ? { reason: result.reason } : {}),
        lastNudgeAt: result.lastNudgeAt,
        nextNudgeAt: result.nextNudgeAt,
      };
      return payload;
    },
  );

  app.post(
    '/api/games/:slug/bot-matches/cleanup',
    { preHandler: [requireAuth, limitMutation] },
    async (request) => {
      const parsedParams = gameSlugParamSchema.safeParse(request.params);
      if (!parsedParams.success) {
        throw new HttpError(404, 'Игра не найдена');
      }
      const { slug } = parsedParams.data;

      const userId = request.currentUser.id;
      const ts = now();

      const info = db
        .update(gameMatches)
        .set({ status: 'abandoned', updatedAt: ts, finishedAt: ts })
        .where(
          and(
            eq(gameMatches.gameId, slug),
            eq(gameMatches.player1Id, userId),
            ne(gameMatches.mode, 'pvp'),
            inArray(gameMatches.status, ['setup', 'playing']),
          ),
        )
        .run();

      const removedCount = Number(info.changes ?? 0);
      if (removedCount > 0) {
        hub?.broadcastSync({
          entities: ['games'],
          actorId: userId,
          onlyUserId: userId,
        });
      }

      const payload: GameBotCleanupResponse = { ok: true, removedCount };
      return payload;
    },
  );
}
