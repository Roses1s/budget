import {
  checkGomokuWin,
  chooseGomokuBotMove,
  createEmptyGomokuBoard,
  createGomokuMatchSchema,
  gameReactionInputSchema,
  gomokuMoveSchema,
  isGomokuBoardFull,
  type GomokuBoardSize,
  type GomokuCell,
  type GomokuCoord,
  type GomokuDifficulty,
  type GomokuListResponse,
  type GomokuMatchDto,
  type GomokuMode,
  type GomokuMoveEntry,
  type GomokuStatus,
} from '@budget/shared';
import { and, desc, eq, ne, or } from 'drizzle-orm';
import { type FastifyInstance } from 'fastify';
import { z } from 'zod';
import { type AppDb } from '../db/index.js';
import { coupons, gameMatches, users, type GameMatchRow, type UserRow } from '../db/schema.js';
import { type AppEnv } from '../env.js';
import { generateId } from '../lib/crypto.js';
import { HttpError } from '../lib/errors.js';
import {
  parseGameStateJson,
  pickCouponIconForWager,
  toGameReactionDto,
  type InternalGameReaction,
} from '../lib/game-wager.js';
import { createRequireAuth } from '../plugins/auth.js';
import { type PushService } from '../push/service.js';
import { type RealtimeHub } from '../realtime/hub.js';

const GAME_ID = 'gomoku';
const idParamSchema = z.object({ id: z.string().min(1) });

interface GomokuInternalState {
  boardSize?: GomokuBoardSize;
  board: GomokuCell[][];
  botDifficulty: GomokuDifficulty | null;
  moveCount: number;
  moveHistory?: GomokuMoveEntry[];
  lastMove: GomokuCoord | null;
  winningLine: GomokuCoord[] | null;
  winnerSymbol: 1 | 2 | null;
  isDraw: boolean;
  wager?: string | null;
  wagerCouponId?: string | null;
  lastReaction?: InternalGameReaction | null;
  rematchMatchId?: string | null;
}

function resolveBoardSize(state: GomokuInternalState): GomokuBoardSize {
  if (state.boardSize === 11 || state.boardSize === 15) return state.boardSize;
  return state.board.length === 11 ? 11 : 15;
}

function parseState(raw: string): GomokuInternalState {
  return parseGameStateJson<GomokuInternalState>(raw, 'gomoku');
}

function loadUsersMap(db: AppDb): Map<string, UserRow> {
  const map = new Map<string, UserRow>();
  for (const u of db.select().from(users).all()) {
    map.set(u.id, u);
  }
  return map;
}

function resolveWinnerUserId(row: GameMatchRow): string | null {
  if (row.winnerRole === 'p1') return row.player1Id;
  if (row.winnerRole === 'p2') return row.player2Id;
  return null;
}

function toGomokuDto(
  row: GameMatchRow,
  viewerId: string,
  usersMap: Map<string, UserRow>,
): GomokuMatchDto {
  const state = parseState(row.stateJson);
  const myRole: 'p1' | 'p2' = row.player1Id === viewerId ? 'p1' : 'p2';
  const mySymbol: 1 | 2 = myRole === 'p1' ? 1 : 2;
  const opponentId = row.mode === 'pvp' ? (myRole === 'p1' ? row.player2Id : row.player1Id) : null;
  const opponentName =
    row.mode === 'bot' ? 'Бот' : opponentId ? (usersMap.get(opponentId)?.name ?? null) : null;

  return {
    id: row.id,
    mode: row.mode as GomokuMode,
    boardSize: resolveBoardSize(state),
    botDifficulty: state.botDifficulty,
    status: row.status as GomokuStatus,
    mySymbol,
    opponentName,
    isMyTurn: row.status === 'playing' && row.turnPlayer === myRole,
    board: state.board,
    moveCount: state.moveCount,
    moveHistory: state.moveHistory ?? [],
    lastMove: state.lastMove,
    winningLine: state.winningLine,
    winnerId: resolveWinnerUserId(row),
    winnerSymbol: state.winnerSymbol,
    isDraw: state.isDraw,
    wager: state.wager ?? null,
    wagerCouponId: state.wagerCouponId ?? null,
    lastReaction: toGameReactionDto(state.lastReaction, myRole, row, usersMap),
    rematchMatchId: state.rematchMatchId ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    finishedAt: row.finishedAt,
  };
}

function getParticipantMatch(db: AppDb, matchId: string, userId: string): GameMatchRow {
  const row = db
    .select()
    .from(gameMatches)
    .where(and(eq(gameMatches.id, matchId), eq(gameMatches.gameId, GAME_ID)))
    .get();
  if (!row) {
    throw new HttpError(404, 'Партия не найдена');
  }
  if (row.player1Id !== userId && row.player2Id !== userId) {
    throw new HttpError(403, 'Нет доступа к этой партии');
  }
  return row;
}

export function registerGomokuRoutes(
  app: FastifyInstance,
  deps: { db: AppDb; env: AppEnv; hub?: RealtimeHub; push?: PushService; now?: () => number },
): void {
  const { db, env, hub, push } = deps;
  const now = deps.now ?? (() => Date.now());
  const requireAuth = createRequireAuth(db, env, now);

  app.get('/api/games/gomoku/matches', { preHandler: [requireAuth] }, async (request) => {
    const userId = request.currentUser.id;
    const usersMap = loadUsersMap(db);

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
      .all();

    const activeMatches: GomokuMatchDto[] = [];
    const recentMatches: GomokuMatchDto[] = [];
    let played = 0;
    let wins = 0;
    let pvpWins = 0;

    for (const row of rows) {
      const dto = toGomokuDto(row, userId, usersMap);
      if (row.status === 'playing') {
        activeMatches.push(dto);
      } else {
        if (recentMatches.length < 12) {
          recentMatches.push(dto);
        }
        if (row.status === 'finished') {
          played += 1;
          if (dto.winnerId === userId) {
            wins += 1;
            if (row.mode === 'pvp') pvpWins += 1;
          }
        }
      }
    }

    const pendingCount = activeMatches.filter((m) => m.isMyTurn).length;

    const response: GomokuListResponse = {
      activeMatches,
      recentMatches,
      pendingCount,
      stats: { played, wins, pvpWins },
    };
    return response;
  });

  app.get('/api/games/gomoku/matches/:id', { preHandler: [requireAuth] }, async (request) => {
    const { id } = idParamSchema.parse(request.params);
    const row = getParticipantMatch(db, id, request.currentUser.id);
    const usersMap = loadUsersMap(db);
    return { match: toGomokuDto(row, request.currentUser.id, usersMap) };
  });

  app.post('/api/games/gomoku/matches', { preHandler: [requireAuth] }, async (request, reply) => {
    const input = createGomokuMatchSchema.parse(request.body);
    const userId = request.currentUser.id;
    const ts = now();
    const usersMap = loadUsersMap(db);

    let player2Id: string | null = null;
    if (input.mode === 'pvp') {
      const partner = db.select().from(users).where(ne(users.id, userId)).get();
      if (!partner) {
        throw new HttpError(400, 'Партнёр ещё не создан в приложении');
      }
      player2Id = partner.id;
    }

    const cleanWager = input.mode === 'pvp' && input.wager?.trim() ? input.wager.trim() : null;
    const boardSize: GomokuBoardSize = input.boardSize;

    const state: GomokuInternalState = {
      boardSize,
      board: createEmptyGomokuBoard(boardSize),
      botDifficulty: input.mode === 'bot' ? input.botDifficulty : null,
      moveCount: 0,
      moveHistory: [],
      lastMove: null,
      winningLine: null,
      winnerSymbol: null,
      isDraw: false,
      wager: cleanWager,
      wagerCouponId: null,
      lastReaction: null,
      rematchMatchId: null,
    };

    const id = generateId('gm');
    db.insert(gameMatches)
      .values({
        id,
        gameId: GAME_ID,
        mode: input.mode,
        status: 'playing',
        player1Id: userId,
        player2Id,
        turnPlayer: 'p1',
        winnerRole: null,
        stateJson: JSON.stringify(state),
        createdAt: ts,
        updatedAt: ts,
        finishedAt: null,
      })
      .run();

    hub?.broadcastSync({
      entities: ['games'],
      actorId: userId,
      onlyUserId: input.mode === 'pvp' ? undefined : userId,
    });

    if (input.mode === 'pvp') {
      push?.notifyPartner({
        actorId: userId,
        category: 'games',
        title: '5 в ряд',
        body: `${request.currentUser.name} начал(а) новую партию`,
        url: '/games',
        tag: `game:gomoku:${id}`,
      });
    }

    const created = db.select().from(gameMatches).where(eq(gameMatches.id, id)).get()!;
    return reply.code(201).send({ match: toGomokuDto(created, userId, usersMap) });
  });

  app.post('/api/games/gomoku/matches/:id/move', { preHandler: [requireAuth] }, async (request) => {
    const { id } = idParamSchema.parse(request.params);
    const input = gomokuMoveSchema.parse(request.body);
    const userId = request.currentUser.id;
    const ts = now();

    const { updated, nextStatus } = db.transaction((tx) => {
      const row = tx
        .select()
        .from(gameMatches)
        .where(and(eq(gameMatches.id, id), eq(gameMatches.gameId, GAME_ID)))
        .get();
      if (!row) {
        throw new HttpError(404, 'Партия не найдена');
      }
      if (row.player1Id !== userId && row.player2Id !== userId) {
        throw new HttpError(403, 'Нет доступа к этой партии');
      }
      if (row.status !== 'playing') {
        throw new HttpError(409, 'Партия уже завершена');
      }
      const myRole: 'p1' | 'p2' = row.player1Id === userId ? 'p1' : 'p2';
      if (row.turnPlayer !== myRole) {
        throw new HttpError(409, 'Сейчас ход соперника');
      }

      const state = parseState(row.stateJson);
      const boardSize = resolveBoardSize(state);
      if (input.x >= boardSize || input.y >= boardSize) {
        throw new HttpError(400, 'Координаты выходят за пределы поля');
      }
      if (state.board[input.y]?.[input.x] !== 0) {
        throw new HttpError(400, 'Эта клетка уже занята');
      }

      const mySymbol: 1 | 2 = myRole === 'p1' ? 1 : 2;
      state.board[input.y]![input.x] = mySymbol;
      state.moveCount += 1;
      state.lastMove = { x: input.x, y: input.y };
      state.moveHistory = [
        ...(state.moveHistory ?? []),
        { x: input.x, y: input.y, symbol: mySymbol },
      ];

      let status: GomokuStatus = 'playing';
      let winnerRole: 'p1' | 'p2' | null = null;
      let finishedAt: number | null = null;
      let nextTurn: 'p1' | 'p2' = myRole === 'p1' ? 'p2' : 'p1';

      const myWin = checkGomokuWin(state.board, input.x, input.y, mySymbol);
      if (myWin) {
        status = 'finished';
        state.winningLine = myWin;
        state.winnerSymbol = mySymbol;
        winnerRole = myRole;
        finishedAt = ts;
      } else if (isGomokuBoardFull(state.board)) {
        status = 'finished';
        state.isDraw = true;
        finishedAt = ts;
      } else if (row.mode === 'bot') {
        const diff = state.botDifficulty ?? 'medium';
        const botCoord = chooseGomokuBotMove(state.board, 2, diff);
        state.board[botCoord.y]![botCoord.x] = 2;
        state.moveCount += 1;
        state.lastMove = botCoord;
        state.moveHistory = [
          ...(state.moveHistory ?? []),
          { x: botCoord.x, y: botCoord.y, symbol: 2 },
        ];

        const botWin = checkGomokuWin(state.board, botCoord.x, botCoord.y, 2);
        if (botWin) {
          status = 'finished';
          state.winningLine = botWin;
          state.winnerSymbol = 2;
          winnerRole = 'p2'; // Bot
          finishedAt = ts;
        } else if (isGomokuBoardFull(state.board)) {
          status = 'finished';
          state.isDraw = true;
          finishedAt = ts;
        } else {
          nextTurn = 'p1';
        }
      }

      tx.update(gameMatches)
        .set({
          status,
          winnerRole,
          turnPlayer: nextTurn,
          stateJson: JSON.stringify(state),
          updatedAt: ts,
          finishedAt,
        })
        .where(eq(gameMatches.id, id))
        .run();

      const nextRow = tx.select().from(gameMatches).where(eq(gameMatches.id, id)).get();
      if (!nextRow) throw new HttpError(500, 'Не удалось сохранить ход');
      return { updated: nextRow, nextStatus: status };
    });

    hub?.broadcastSync({
      entities: nextStatus === 'finished' ? ['games', 'analytics'] : ['games'],
      actorId: userId,
      onlyUserId: updated.mode === 'pvp' ? undefined : userId,
    });

    if (updated.mode === 'pvp') {
      push?.notifyPartner({
        actorId: userId,
        category: 'games',
        title: '5 в ряд',
        body:
          nextStatus === 'finished'
            ? `${request.currentUser.name} завершил(а) партию — посмотри итог`
            : `${request.currentUser.name} сделал(а) ход — твоя очередь`,
        url: '/games',
        tag: `game:gomoku:${updated.id}`,
      });
    }

    const usersMap = loadUsersMap(db);
    return { match: toGomokuDto(updated, userId, usersMap) };
  });

  app.post(
    '/api/games/gomoku/matches/:id/abandon',
    { preHandler: [requireAuth] },
    async (request) => {
      const { id } = idParamSchema.parse(request.params);
      const userId = request.currentUser.id;
      const row = getParticipantMatch(db, id, userId);

      if (row.status === 'finished' || row.status === 'abandoned') {
        const usersMap = loadUsersMap(db);
        return { match: toGomokuDto(row, userId, usersMap) };
      }

      const ts = now();
      db.update(gameMatches)
        .set({
          status: 'abandoned',
          updatedAt: ts,
          finishedAt: ts,
        })
        .where(eq(gameMatches.id, id))
        .run();

      hub?.broadcastSync({
        entities: ['games'],
        actorId: userId,
        onlyUserId: row.mode === 'pvp' ? undefined : userId,
      });

      const updated = db.select().from(gameMatches).where(eq(gameMatches.id, id)).get()!;
      const usersMap = loadUsersMap(db);
      return { match: toGomokuDto(updated, userId, usersMap) };
    },
  );

  app.post(
    '/api/games/gomoku/matches/:id/reaction',
    { preHandler: [requireAuth] },
    async (request) => {
      const { id } = idParamSchema.parse(request.params);
      const { text } = gameReactionInputSchema.parse(request.body);
      const userId = request.currentUser.id;
      const row = getParticipantMatch(db, id, userId);

      if (row.mode !== 'pvp') {
        throw new HttpError(400, 'Реакции доступны только в игре с партнёром');
      }

      const myRole: 'p1' | 'p2' = row.player1Id === userId ? 'p1' : 'p2';
      const ts = now();
      const state = parseState(row.stateJson);
      state.lastReaction = { by: myRole, text, at: ts };

      db.update(gameMatches)
        .set({ stateJson: JSON.stringify(state), updatedAt: ts })
        .where(eq(gameMatches.id, id))
        .run();

      hub?.broadcastSync({ entities: ['games'], actorId: userId });

      const updated = db.select().from(gameMatches).where(eq(gameMatches.id, id)).get()!;
      const usersMap = loadUsersMap(db);
      return { match: toGomokuDto(updated, userId, usersMap) };
    },
  );

  app.post(
    '/api/games/gomoku/matches/:id/claim-wager',
    { preHandler: [requireAuth] },
    async (request) => {
      const { id } = idParamSchema.parse(request.params);
      const userId = request.currentUser.id;
      const row = getParticipantMatch(db, id, userId);

      if (row.mode !== 'pvp' || row.status !== 'finished') {
        throw new HttpError(400, 'Купон можно получить только после завершения PvP-партии');
      }
      const winnerId = resolveWinnerUserId(row);
      if (winnerId !== userId) {
        throw new HttpError(403, 'Забрать желание может только победитель');
      }
      const loserId = row.player1Id === userId ? row.player2Id : row.player1Id;
      if (!loserId) throw new HttpError(400, 'Партнёр не найден');

      const ts = now();
      const couponId = generateId('cp');
      let wagerText = '';

      const updated = db.transaction((tx) => {
        const fresh = tx.select().from(gameMatches).where(eq(gameMatches.id, id)).get()!;
        const state = parseState(fresh.stateJson);
        if (!state.wager) throw new HttpError(400, 'Эта партия была без желания на кону');
        if (state.wagerCouponId) throw new HttpError(409, 'Купон за эту партию уже получен');

        wagerText = state.wager;
        tx.insert(coupons)
          .values({
            id: couponId,
            title: wagerText,
            description: 'Выиграно в «5 в ряд»',
            icon: pickCouponIconForWager(wagerText),
            fromUserId: loserId,
            toUserId: userId,
            status: 'active',
            redeemedAt: null,
            fulfilledAt: null,
            createdAt: ts,
            updatedAt: ts,
          })
          .run();

        state.wagerCouponId = couponId;
        tx.update(gameMatches)
          .set({ stateJson: JSON.stringify(state), updatedAt: ts })
          .where(eq(gameMatches.id, id))
          .run();

        return tx.select().from(gameMatches).where(eq(gameMatches.id, id)).get()!;
      });

      hub?.broadcastSync({ entities: ['games', 'together'], actorId: userId });
      push?.notifyPartner({
        actorId: userId,
        category: 'games',
        title: '5 в ряд · купон',
        body: `${request.currentUser.name} забрал(а) выигрышный купон: «${wagerText}»`,
        url: '/together?tab=coupons',
        tag: `game:gomoku:wager:${id}`,
      });

      const usersMap = loadUsersMap(db);
      return { match: toGomokuDto(updated, userId, usersMap), couponId };
    },
  );

  app.post(
    '/api/games/gomoku/matches/:id/rematch',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const userId = request.currentUser.id;
      const usersMap = loadUsersMap(db);
      const ts = now();

      const result = db.transaction((tx) => {
        const row = tx
          .select()
          .from(gameMatches)
          .where(and(eq(gameMatches.id, id), eq(gameMatches.gameId, GAME_ID)))
          .get();
        if (!row || (row.player1Id !== userId && row.player2Id !== userId)) {
          throw new HttpError(404, 'Партия не найдена');
        }
        if (row.status !== 'finished' && row.status !== 'abandoned') {
          throw new HttpError(400, 'Реванш доступен после окончания партии');
        }

        const prevState = parseState(row.stateJson);
        if (prevState.rematchMatchId) {
          const existing = tx
            .select()
            .from(gameMatches)
            .where(eq(gameMatches.id, prevState.rematchMatchId))
            .get();
          if (existing) {
            return { match: existing, createdNew: false, mode: row.mode };
          }
        }

        const newId = generateId('gm');
        // Swap who goes first in PvP rematch!
        const nextP1 = row.mode === 'pvp' && row.player2Id ? row.player2Id : row.player1Id;
        const nextP2 = row.mode === 'pvp' ? row.player1Id : null;

        const prevBoardSize = resolveBoardSize(prevState);
        const nextState: GomokuInternalState = {
          boardSize: prevBoardSize,
          board: createEmptyGomokuBoard(prevBoardSize),
          botDifficulty: prevState.botDifficulty,
          moveCount: 0,
          moveHistory: [],
          lastMove: null,
          winningLine: null,
          winnerSymbol: null,
          isDraw: false,
          wager: row.mode === 'pvp' ? (prevState.wager ?? null) : null,
          wagerCouponId: null,
          lastReaction: null,
          rematchMatchId: null,
        };

        tx.insert(gameMatches)
          .values({
            id: newId,
            gameId: GAME_ID,
            mode: row.mode,
            status: 'playing',
            player1Id: nextP1,
            player2Id: nextP2,
            turnPlayer: 'p1',
            winnerRole: null,
            stateJson: JSON.stringify(nextState),
            createdAt: ts,
            updatedAt: ts,
            finishedAt: null,
          })
          .run();

        prevState.rematchMatchId = newId;
        tx.update(gameMatches)
          .set({ stateJson: JSON.stringify(prevState), updatedAt: ts })
          .where(eq(gameMatches.id, id))
          .run();

        const created = tx.select().from(gameMatches).where(eq(gameMatches.id, newId)).get()!;
        return { match: created, createdNew: true, mode: row.mode };
      });

      if (!result.createdNew) {
        return reply.code(200).send({ match: toGomokuDto(result.match, userId, usersMap) });
      }

      hub?.broadcastSync({
        entities: ['games'],
        actorId: userId,
        onlyUserId: result.mode === 'pvp' ? undefined : userId,
      });

      if (result.mode === 'pvp') {
        push?.notifyPartner({
          actorId: userId,
          category: 'games',
          title: '5 в ряд · реванш',
          body: `${request.currentUser.name} зовёт на реванш!`,
          url: '/games/gomoku',
          tag: `game:gomoku:${result.match.id}`,
        });
      }

      return reply.code(201).send({ match: toGomokuDto(result.match, userId, usersMap) });
    },
  );
}
