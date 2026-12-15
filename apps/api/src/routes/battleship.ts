import {
  chooseBotShot,
  countAliveShips,
  createBattleshipMatchSchema,
  fireShotSchema,
  generateRandomFleet,
  isShipSunk,
  resolveShot,
  submitFleetSchema,
  validateFleetPlacement,
  type BattleshipListResponse,
  type BattleshipMatchStateDto,
  type BattleshipMatchSummaryDto,
  type BattleshipMode,
  type BattleshipStatsDto,
  type BattleshipStatus,
  type ShipPlacement,
  type ShotRecord,
  type ShotResult,
} from '@budget/shared';
import { and, desc, eq, ne, or } from 'drizzle-orm';
import { type FastifyInstance } from 'fastify';
import { z } from 'zod';
import { type AppDb } from '../db/index.js';
import { gameMatches, users, type GameMatchRow, type UserRow } from '../db/schema.js';
import { type AppEnv } from '../env.js';
import { generateId } from '../lib/crypto.js';
import { HttpError } from '../lib/errors.js';
import { createRequireAuth } from '../plugins/auth.js';
import { type RealtimeHub } from '../realtime/hub.js';

const GAME_ID = 'battleship';

const idParamSchema = z.object({
  id: z.string().min(1),
});

interface PlayerBoardInternal {
  ready: boolean;
  ships: ShipPlacement[];
  /** Shots received ON this player's board (fired by the opponent) */
  shotsReceived: ShotRecord[];
}

interface BattleshipInternalState {
  p1: PlayerBoardInternal;
  p2: PlayerBoardInternal;
  moveCount: number;
  lastShot: {
    shooter: 'p1' | 'p2';
    x: number;
    y: number;
    result: ShotResult;
  } | null;
}

function parseState(raw: string): BattleshipInternalState {
  return JSON.parse(raw) as BattleshipInternalState;
}

function getRole(row: GameMatchRow, userId: string): 'p1' | 'p2' | null {
  if (row.player1Id === userId) return 'p1';
  if (row.player2Id === userId) return 'p2';
  return null;
}

function opponentLabel(
  row: GameMatchRow,
  myRole: 'p1' | 'p2',
  usersById: Map<string, UserRow>,
): { name: string; avatarColor: string | null } {
  if (row.mode === 'bot_easy') return { name: 'Бот (лёгкий)', avatarColor: null };
  if (row.mode === 'bot_medium') return { name: 'Бот (средний)', avatarColor: null };
  const oppId = myRole === 'p1' ? row.player2Id : row.player1Id;
  const opp = oppId ? usersById.get(oppId) : undefined;
  return {
    name: opp?.name ?? 'Партнёр',
    avatarColor: opp?.avatarColor ?? null,
  };
}

function toSummaryDto(
  row: GameMatchRow,
  userId: string,
  state: BattleshipInternalState,
  usersById: Map<string, UserRow>,
): BattleshipMatchSummaryDto {
  const myRole = getRole(row, userId);
  if (!myRole) throw new HttpError(404, 'Матч не найден');

  const opp = opponentLabel(row, myRole, usersById);
  const winnerRole = (row.winnerRole as 'p1' | 'p2' | null) ?? null;

  return {
    id: row.id,
    mode: row.mode as BattleshipMode,
    status: row.status as BattleshipStatus,
    myRole,
    opponentName: opp.name,
    opponentAvatarColor: opp.avatarColor,
    isMyTurn: row.status === 'playing' && row.turnPlayer === myRole,
    winnerRole,
    didIWin: winnerRole ? winnerRole === myRole : null,
    moveCount: state.moveCount,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    finishedAt: row.finishedAt,
  };
}

/**
 * STRICT PRIVACY SANITIZER:
 * Never returns opponent's unsunk ships while status !== 'finished'.
 */
export function sanitizeBattleshipStateForUser(
  row: GameMatchRow,
  userId: string,
  usersById: Map<string, UserRow>,
): BattleshipMatchStateDto {
  const myRole = getRole(row, userId);
  if (!myRole) throw new HttpError(404, 'Матч не найден');

  const state = parseState(row.stateJson);
  const myInternal = myRole === 'p1' ? state.p1 : state.p2;
  const oppInternal = myRole === 'p1' ? state.p2 : state.p1;
  const summary = toSummaryDto(row, userId, state, usersById);

  // CRITICAL: Only expose opponent ships that are completely sunk (or after match is finished)
  const revealedShips =
    row.status === 'finished'
      ? oppInternal.ships
      : oppInternal.ships.filter((ship) => isShipSunk(ship, oppInternal.shotsReceived));

  return {
    ...summary,
    myBoard: {
      ready: myInternal.ready,
      ships: myInternal.ships,
      incomingShots: myInternal.shotsReceived,
      shipsAlive: myInternal.ready
        ? countAliveShips(myInternal.ships, myInternal.shotsReceived)
        : 0,
    },
    opponentBoard: {
      ready: oppInternal.ready,
      revealedShips,
      myShots: oppInternal.shotsReceived,
      shipsAlive: oppInternal.ready
        ? countAliveShips(oppInternal.ships, oppInternal.shotsReceived)
        : 0,
    },
    lastShot: state.lastShot
      ? {
          by: state.lastShot.shooter === myRole ? 'me' : 'opponent',
          x: state.lastShot.x,
          y: state.lastShot.y,
          result: state.lastShot.result,
        }
      : null,
  };
}

function loadUsersMap(db: AppDb): Map<string, UserRow> {
  const all = db.select().from(users).all();
  return new Map(all.map((u) => [u.id, u]));
}

export function registerBattleshipRoutes(
  app: FastifyInstance,
  deps: { db: AppDb; env: AppEnv; hub?: RealtimeHub; now: () => number },
): void {
  const { db, env, hub, now } = deps;
  const requireAuth = createRequireAuth(db, env, now);

  app.get('/api/games/battleship/matches', { preHandler: requireAuth }, async (request) => {
    const userId = request.currentUser.id;
    const usersById = loadUsersMap(db);

    const rows = db
      .select()
      .from(gameMatches)
      .where(
        and(
          eq(gameMatches.gameId, GAME_ID),
          or(eq(gameMatches.player1Id, userId), eq(gameMatches.player2Id, userId)),
        ),
      )
      .orderBy(desc(gameMatches.updatedAt))
      .limit(50)
      .all();

    const activeMatches: BattleshipMatchSummaryDto[] = [];
    const recentMatches: BattleshipMatchSummaryDto[] = [];
    const stats: BattleshipStatsDto = {
      botWins: 0,
      botLosses: 0,
      pvpMyWins: 0,
      pvpPartnerWins: 0,
    };

    for (const row of rows) {
      const state = parseState(row.stateJson);
      const summary = toSummaryDto(row, userId, state, usersById);

      if (row.status === 'setup' || row.status === 'playing') {
        activeMatches.push(summary);
      } else if (row.status === 'finished') {
        if (recentMatches.length < 10) {
          recentMatches.push(summary);
        }
        if (row.mode === 'pvp') {
          if (summary.didIWin === true) stats.pvpMyWins += 1;
          else if (summary.didIWin === false) stats.pvpPartnerWins += 1;
        } else {
          if (summary.didIWin === true) stats.botWins += 1;
          else if (summary.didIWin === false) stats.botLosses += 1;
        }
      }
    }

    const response: BattleshipListResponse = {
      activeMatches,
      recentMatches,
      stats,
    };
    return response;
  });

  app.post('/api/games/battleship/matches', { preHandler: requireAuth }, async (request, reply) => {
    const { mode } = createBattleshipMatchSchema.parse(request.body);
    const userId = request.currentUser.id;
    const timestamp = now();
    const id = generateId('bsm');

    let player2Id: string | null = null;
    const isBot = mode !== 'pvp';

    if (!isBot) {
      const partner = db.select().from(users).where(ne(users.id, userId)).get();
      if (!partner) {
        throw new HttpError(400, 'Для игры онлайн нужен второй зарегистрированный участник');
      }
      player2Id = partner.id;
    }

    const initialState: BattleshipInternalState = {
      p1: { ready: false, ships: [], shotsReceived: [] },
      p2: isBot
        ? { ready: true, ships: generateRandomFleet(), shotsReceived: [] }
        : { ready: false, ships: [], shotsReceived: [] },
      moveCount: 0,
      lastShot: null,
    };

    db.insert(gameMatches)
      .values({
        id,
        gameId: GAME_ID,
        mode,
        status: 'setup',
        player1Id: userId,
        player2Id,
        turnPlayer: 'p1',
        winnerRole: null,
        stateJson: JSON.stringify(initialState),
        createdAt: timestamp,
        updatedAt: timestamp,
        finishedAt: null,
      })
      .run();

    const created = db.select().from(gameMatches).where(eq(gameMatches.id, id)).get();
    if (!created) throw new HttpError(500, 'Не удалось создать матч');

    hub?.broadcastSync({
      entities: ['games'],
      actorId: userId,
      onlyUserId: isBot ? userId : undefined,
    });

    const usersById = loadUsersMap(db);
    return reply.code(201).send({
      match: sanitizeBattleshipStateForUser(created, userId, usersById),
    });
  });

  app.get('/api/games/battleship/matches/:id', { preHandler: requireAuth }, async (request) => {
    const { id } = idParamSchema.parse(request.params);
    const userId = request.currentUser.id;

    const row = db
      .select()
      .from(gameMatches)
      .where(and(eq(gameMatches.id, id), eq(gameMatches.gameId, GAME_ID)))
      .get();
    if (!row || !getRole(row, userId)) {
      throw new HttpError(404, 'Матч не найден');
    }

    const usersById = loadUsersMap(db);
    return {
      match: sanitizeBattleshipStateForUser(row, userId, usersById),
    };
  });

  app.post(
    '/api/games/battleship/matches/:id/fleet',
    { preHandler: requireAuth },
    async (request) => {
      const { id } = idParamSchema.parse(request.params);
      const { ships } = submitFleetSchema.parse(request.body);
      const userId = request.currentUser.id;
      const timestamp = now();

      const validation = validateFleetPlacement(ships);
      if (!validation.valid) {
        throw new HttpError(400, validation.error ?? 'Некорректная расстановка кораблей');
      }

      const updatedRow = db.transaction((tx) => {
        const row = tx
          .select()
          .from(gameMatches)
          .where(and(eq(gameMatches.id, id), eq(gameMatches.gameId, GAME_ID)))
          .get();
        if (!row) throw new HttpError(404, 'Матч не найден');

        const role = getRole(row, userId);
        if (!role) throw new HttpError(404, 'Матч не найден');
        if (row.status !== 'setup') {
          throw new HttpError(409, 'Расстановка кораблей уже завершена');
        }

        const state = parseState(row.stateJson);
        const myBoard = role === 'p1' ? state.p1 : state.p2;
        if (myBoard.ready) {
          throw new HttpError(409, 'Ваш флот уже подтверждён');
        }

        myBoard.ships = ships;
        myBoard.ready = true;

        const bothReady = state.p1.ready && state.p2.ready;
        const nextStatus: BattleshipStatus = bothReady ? 'playing' : 'setup';

        tx.update(gameMatches)
          .set({
            status: nextStatus,
            stateJson: JSON.stringify(state),
            updatedAt: timestamp,
          })
          .where(eq(gameMatches.id, id))
          .run();

        const next = tx.select().from(gameMatches).where(eq(gameMatches.id, id)).get();
        if (!next) throw new HttpError(500, 'Не удалось сохранить расстановку');
        return next;
      });

      hub?.broadcastSync({
        entities: ['games'],
        actorId: userId,
        onlyUserId: updatedRow.mode === 'pvp' ? undefined : userId,
      });

      const usersById = loadUsersMap(db);
      return {
        match: sanitizeBattleshipStateForUser(updatedRow, userId, usersById),
      };
    },
  );

  app.post(
    '/api/games/battleship/matches/:id/shot',
    { preHandler: requireAuth },
    async (request) => {
      const { id } = idParamSchema.parse(request.params);
      const { x, y } = fireShotSchema.parse(request.body);
      const userId = request.currentUser.id;
      const timestamp = now();

      const { updatedRow, shotResult, botShots } = db.transaction((tx) => {
        const row = tx
          .select()
          .from(gameMatches)
          .where(and(eq(gameMatches.id, id), eq(gameMatches.gameId, GAME_ID)))
          .get();
        if (!row) throw new HttpError(404, 'Матч не найден');

        const role = getRole(row, userId);
        if (!role) throw new HttpError(404, 'Матч не найден');
        if (row.status !== 'playing') {
          throw new HttpError(409, 'Матч сейчас не в фазе боя');
        }
        if (row.turnPlayer !== role) {
          throw new HttpError(409, 'Сейчас ход соперника');
        }

        const state = parseState(row.stateJson);
        const oppRole: 'p1' | 'p2' = role === 'p1' ? 'p2' : 'p1';
        const targetBoard = oppRole === 'p1' ? state.p1 : state.p2;

        let outcome;
        try {
          outcome = resolveShot(targetBoard.ships, targetBoard.shotsReceived, x, y);
        } catch (err) {
          throw new HttpError(400, err instanceof Error ? err.message : 'Некорректный выстрел');
        }

        targetBoard.shotsReceived = outcome.newShots;
        state.moveCount += 1;
        state.lastShot = { shooter: role, x, y, result: outcome.result };

        let nextStatus: BattleshipStatus = 'playing';
        let nextTurn: 'p1' | 'p2' = role;
        let winnerRole: 'p1' | 'p2' | null = null;
        let finishedAt: number | null = null;
        const collectedBotShots: Array<{ x: number; y: number; result: ShotResult }> = [];

        if (outcome.allSunk) {
          nextStatus = 'finished';
          winnerRole = role;
          finishedAt = timestamp;
        } else if (outcome.result === 'miss') {
          nextTurn = oppRole;

          // If playing vs bot, immediately run bot's turn(s) server-side
          if (row.mode === 'bot_easy' || row.mode === 'bot_medium') {
            const difficulty = row.mode === 'bot_medium' ? 'medium' : 'easy';
            let botKeepsTurn = true;
            let guard = 0;

            while (botKeepsTurn && nextStatus === 'playing' && guard < 100) {
              guard++;
              const pick = chooseBotShot(state.p1.shotsReceived, difficulty);
              const botOutcome = resolveShot(
                state.p1.ships,
                state.p1.shotsReceived,
                pick.x,
                pick.y,
              );
              state.p1.shotsReceived = botOutcome.newShots;
              state.moveCount += 1;
              state.lastShot = {
                shooter: 'p2',
                x: pick.x,
                y: pick.y,
                result: botOutcome.result,
              };
              collectedBotShots.push({ x: pick.x, y: pick.y, result: botOutcome.result });

              if (botOutcome.allSunk) {
                nextStatus = 'finished';
                winnerRole = 'p2';
                finishedAt = timestamp;
                botKeepsTurn = false;
              } else if (botOutcome.result === 'miss') {
                nextTurn = 'p1';
                botKeepsTurn = false;
              }
            }
          }
        }

        tx.update(gameMatches)
          .set({
            status: nextStatus,
            turnPlayer: nextTurn,
            winnerRole,
            stateJson: JSON.stringify(state),
            updatedAt: timestamp,
            finishedAt,
          })
          .where(eq(gameMatches.id, id))
          .run();

        const next = tx.select().from(gameMatches).where(eq(gameMatches.id, id)).get();
        if (!next) throw new HttpError(500, 'Не удалось сохранить ход');

        return {
          updatedRow: next,
          shotResult: outcome.result,
          botShots: collectedBotShots,
        };
      });

      hub?.broadcastSync({
        entities: ['games'],
        actorId: userId,
        onlyUserId: updatedRow.mode === 'pvp' ? undefined : userId,
      });

      const usersById = loadUsersMap(db);
      return {
        result: shotResult,
        botShots,
        match: sanitizeBattleshipStateForUser(updatedRow, userId, usersById),
      };
    },
  );

  app.post(
    '/api/games/battleship/matches/:id/surrender',
    { preHandler: requireAuth },
    async (request) => {
      const { id } = idParamSchema.parse(request.params);
      const userId = request.currentUser.id;
      const timestamp = now();

      const updatedRow = db.transaction((tx) => {
        const row = tx
          .select()
          .from(gameMatches)
          .where(and(eq(gameMatches.id, id), eq(gameMatches.gameId, GAME_ID)))
          .get();
        if (!row) throw new HttpError(404, 'Матч не найден');

        const role = getRole(row, userId);
        if (!role) throw new HttpError(404, 'Матч не найден');
        if (row.status === 'finished' || row.status === 'abandoned') {
          return row;
        }

        const oppRole: 'p1' | 'p2' = role === 'p1' ? 'p2' : 'p1';
        const nextStatus: BattleshipStatus = row.status === 'playing' ? 'finished' : 'abandoned';
        const winnerRole = row.status === 'playing' ? oppRole : null;

        tx.update(gameMatches)
          .set({
            status: nextStatus,
            winnerRole,
            updatedAt: timestamp,
            finishedAt: timestamp,
          })
          .where(eq(gameMatches.id, id))
          .run();

        const next = tx.select().from(gameMatches).where(eq(gameMatches.id, id)).get();
        if (!next) throw new HttpError(500, 'Не удалось завершить матч');
        return next;
      });

      hub?.broadcastSync({
        entities: ['games'],
        actorId: userId,
        onlyUserId: updatedRow.mode === 'pvp' ? undefined : userId,
      });

      const usersById = loadUsersMap(db);
      return {
        match: sanitizeBattleshipStateForUser(updatedRow, userId, usersById),
      };
    },
  );
}
