import {
  type GameSlug,
  type GamesAttentionItem,
  type GamesAttentionResponse,
} from '@budget/shared';
import { and, desc, eq, inArray, or } from 'drizzle-orm';
import { type FastifyInstance } from 'fastify';
import { type AppDb } from '../db/index.js';
import { gameMatches, users, type UserRow } from '../db/schema.js';
import { type AppEnv } from '../env.js';
import { createRequireAuth } from '../plugins/auth.js';

const GAME_TITLES: Record<GameSlug, string> = {
  battleship: 'Морской бой',
  wordle: '5 букв',
  gomoku: '5 в ряд',
  quiz: 'Викторина для двоих',
  uno: 'УНО',
};

function isKnownSlug(slug: string): slug is GameSlug {
  return (
    slug === 'battleship' ||
    slug === 'wordle' ||
    slug === 'gomoku' ||
    slug === 'quiz' ||
    slug === 'uno'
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
          actionLabel = 'Пройдите викторину';
        }
      } else if (row.gameId === 'uno') {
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
      byGame.battleship + byGame.wordle + byGame.gomoku + byGame.quiz + byGame.uno;
    const response: GamesAttentionResponse = {
      pendingCount,
      byGame,
      pendingItem: pvpPendingItems[0] ?? anyPendingItems[0] ?? null,
    };
    return response;
  });
}
