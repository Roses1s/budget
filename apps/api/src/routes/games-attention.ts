/**
 * Единые эндпоинты лобби мини-игр:
 * - `GET /api/games/attention` — бейджи ожидания и список «Ждут твоего хода» (`pendingItems`).
 * - `GET /api/games/overview` — общий PvP-счёт пары (всё время, текущий месяц, серия побед, по играм).
 */
import {
  type GameOverviewPerGameDto,
  type GamesAttentionItem,
  type GamesAttentionResponse,
  type GamesOverviewResponse,
  type GameSlug,
} from '@budget/shared';
import { and, desc, eq, inArray, or } from 'drizzle-orm';
import { type FastifyInstance } from 'fastify';
import { type AppDb } from '../db/index.js';
import { gameMatches, users, type UserRow } from '../db/schema.js';
import { type AppEnv } from '../env.js';
import { currentMoscowDate } from '../lib/date.js';
import { createRequireAuth } from '../plugins/auth.js';

const ALL_SLUGS: readonly GameSlug[] = [
  'battleship',
  'uno',
  'uno-deluxe',
  'wordle',
  'gomoku',
  'quiz',
];

const GAME_TITLES: Record<GameSlug, string> = {
  battleship: 'Морской бой',
  wordle: '5 букв',
  gomoku: '5 в ряд',
  quiz: 'Викторина для двоих',
  uno: 'УНО',
  'uno-deluxe': 'УНО Deluxe',
};

function isKnownSlug(slug: string): slug is GameSlug {
  return (
    slug === 'battleship' ||
    slug === 'wordle' ||
    slug === 'gomoku' ||
    slug === 'quiz' ||
    slug === 'uno' ||
    slug === 'uno-deluxe'
  );
}

export function registerGamesAttentionRoutes(
  app: FastifyInstance,
  deps: { db: AppDb; env: AppEnv; now?: () => number },
): void {
  const { db, env } = deps;
  const now = deps.now ?? (() => Date.now());
  const requireAuth = createRequireAuth(db, env, now);

  app.get('/api/games/attention', { preHandler: [requireAuth] }, async (request) => {
    const userId = request.currentUser.id;
    const usersMap = new Map<string, UserRow>();
    for (const u of db.select().from(users).all()) {
      usersMap.set(u.id, u);
    }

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
      wordle: 0,
      gomoku: 0,
      quiz: 0,
      uno: 0,
      'uno-deluxe': 0,
    };

    const pvpPendingItems: GamesAttentionItem[] = [];
    const anyPendingItems: GamesAttentionItem[] = [];

    for (const row of activeRows) {
      if (!isKnownSlug(row.gameId)) continue;
      const myRole: 'p1' | 'p2' = row.player1Id === userId ? 'p1' : 'p2';
      let needsAction = false;
      let actionLabel = 'Ваш ход';

      if (row.gameId === 'battleship') {
        if (row.status === 'setup') {
          try {
            const parsed = JSON.parse(row.stateJson) as {
              p1?: { ready?: boolean };
              p2?: { ready?: boolean };
            };
            const myReady = myRole === 'p1' ? parsed.p1?.ready : parsed.p2?.ready;
            if (!myReady) {
              needsAction = true;
              actionLabel = 'Расставьте флот';
            }
          } catch {
            // ignore
          }
        } else if (row.turnPlayer === myRole) {
          needsAction = true;
          actionLabel = 'Ваш ход';
        }
      } else if (row.gameId === 'wordle') {
        if (row.status === 'playing' && row.turnPlayer === myRole) {
          needsAction = true;
          actionLabel = row.mode === 'pvp' ? 'Угадайте слово от партнёра' : 'Продолжите «5 букв»';
        }
      } else if (row.gameId === 'gomoku') {
        if (row.status === 'playing' && row.turnPlayer === myRole) {
          needsAction = true;
          actionLabel = 'Ваш ход';
        }
      } else if (row.gameId === 'quiz') {
        if (row.status === 'playing' && row.turnPlayer === myRole) {
          needsAction = true;
          let isSync = false;
          try {
            const parsed = JSON.parse(row.stateJson) as { mode?: string };
            isSync = parsed.mode === 'sync';
          } catch {
            // ignore
          }
          actionLabel = isSync ? 'Ответьте на блиц на совпадение' : 'Пройдите викторину';
        }
      } else if (row.gameId === 'uno' || row.gameId === 'uno-deluxe') {
        if (row.status === 'playing') {
          let oppVulnerable = false;
          try {
            const parsed = JSON.parse(row.stateJson) as { unoVulnerable?: string | null };
            const oppRole = myRole === 'p1' ? 'p2' : 'p1';
            oppVulnerable = parsed.unoVulnerable === oppRole;
          } catch {
            // ignore
          }
          if (row.turnPlayer === myRole) {
            needsAction = true;
            actionLabel = oppVulnerable ? 'Ваш ход · можно поймать на УНО!' : 'Ваш ход';
          } else if (oppVulnerable) {
            needsAction = true;
            actionLabel = 'Поймайте на «УНО!» (+2)';
          }
        }
      }

      if (!needsAction) continue;

      byGame[row.gameId] += 1;
      const oppId = row.mode === 'pvp' ? (myRole === 'p1' ? row.player2Id : row.player1Id) : null;
      const item: GamesAttentionItem = {
        gameId: row.gameId,
        gameTitle: GAME_TITLES[row.gameId],
        matchId: row.id,
        opponentName: oppId ? (usersMap.get(oppId)?.name ?? null) : null,
        actionLabel,
        updatedAt: row.updatedAt,
      };
      anyPendingItems.push(item);
      if (row.mode === 'pvp') {
        pvpPendingItems.push(item);
      }
    }

    const pendingCount =
      byGame.battleship +
      byGame.wordle +
      byGame.gomoku +
      byGame.quiz +
      byGame.uno +
      byGame['uno-deluxe'];
    const orderedItems = [
      ...pvpPendingItems,
      ...anyPendingItems.filter((item) => !pvpPendingItems.some((p) => p.matchId === item.matchId)),
    ];
    const response: GamesAttentionResponse = {
      pendingCount,
      byGame,
      pendingItem: orderedItems[0] ?? null,
      pendingItems: orderedItems,
    };
    return response;
  });

  app.get('/api/games/overview', { preHandler: [requireAuth] }, async (request) => {
    const userId = request.currentUser.id;
    const allUsers = db.select().from(users).all();
    const usersMap = new Map<string, UserRow>();
    let partner: UserRow | null = null;
    for (const u of allUsers) {
      usersMap.set(u.id, u);
      if (u.id !== userId) partner = u;
    }

    const finishedPvpRows = db
      .select()
      .from(gameMatches)
      .where(
        and(
          eq(gameMatches.mode, 'pvp'),
          eq(gameMatches.status, 'finished'),
          or(eq(gameMatches.player1Id, userId), eq(gameMatches.player2Id, userId)),
        ),
      )
      .orderBy(desc(gameMatches.finishedAt), desc(gameMatches.updatedAt))
      .all();

    const byGame = {} as Record<GameSlug, GameOverviewPerGameDto>;
    for (const slug of ALL_SLUGS) {
      byGame[slug] = {
        gameId: slug,
        myWins: 0,
        partnerWins: 0,
        draws: 0,
        totalFinished: 0,
      };
    }

    const thisMonthPrefix = currentMoscowDate(now()).slice(0, 7); // YYYY-MM
    const allTime = { myWins: 0, partnerWins: 0, draws: 0, total: 0 };
    const thisMonth = { myWins: 0, partnerWins: 0, draws: 0, total: 0 };

    let streakLeader: 'me' | 'partner' | null = null;
    let streakCount = 0;
    let streakClosed = false;

    for (const row of finishedPvpRows) {
      if (!isKnownSlug(row.gameId)) continue;
      const myRole: 'p1' | 'p2' = row.player1Id === userId ? 'p1' : 'p2';
      const outcome: 'me' | 'partner' | 'draw' =
        row.winnerRole === myRole
          ? 'me'
          : row.winnerRole === 'p1' || row.winnerRole === 'p2'
            ? 'partner'
            : 'draw';

      const bucket = byGame[row.gameId];
      bucket.totalFinished += 1;
      allTime.total += 1;

      const ts = row.finishedAt ?? row.updatedAt;
      const inThisMonth = currentMoscowDate(ts).slice(0, 7) === thisMonthPrefix;
      if (inThisMonth) thisMonth.total += 1;

      if (outcome === 'me') {
        bucket.myWins += 1;
        allTime.myWins += 1;
        if (inThisMonth) thisMonth.myWins += 1;
      } else if (outcome === 'partner') {
        bucket.partnerWins += 1;
        allTime.partnerWins += 1;
        if (inThisMonth) thisMonth.partnerWins += 1;
      } else {
        bucket.draws += 1;
        allTime.draws += 1;
        if (inThisMonth) thisMonth.draws += 1;
      }

      if (!streakClosed) {
        if (outcome === 'draw') {
          streakClosed = true;
        } else if (streakLeader === null) {
          streakLeader = outcome;
          streakCount = 1;
        } else if (streakLeader === outcome) {
          streakCount += 1;
        } else {
          streakClosed = true;
        }
      }
    }

    const response: GamesOverviewResponse = {
      myName: request.currentUser.name,
      partnerName: partner?.name ?? null,
      allTime,
      thisMonth,
      currentStreak:
        streakLeader && streakCount >= 2
          ? {
              leader: streakLeader,
              name: streakLeader === 'me' ? request.currentUser.name : (partner?.name ?? 'Партнёр'),
              count: streakCount,
            }
          : null,
      byGame,
    };

    return response;
  });
}
