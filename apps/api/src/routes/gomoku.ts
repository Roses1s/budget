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
import { eq } from 'drizzle-orm';
import { type FastifyInstance } from 'fastify';
import { gameMatches, type GameMatchRow } from '../db/schema.js';
import { generateId } from '../lib/crypto.js';
import { HttpError } from '../lib/errors.js';
import {
  assertGameParticipant,
  assertNoActivePvpMatch,
  broadcastGameSync,
  createReactionPushCooldown,
  executeClaimGameWager,
  executeGameReaction,
  executeGameRematch,
  GAME_META,
  gameIdParamSchema,
  loadParticipantGameMatch,
  loadPublicUsersMap,
  loadUserGameMatches,
  notifyGamePartner,
  otherGameRole,
  requireGamePartnerId,
  resolveGameRateLimitHooks,
  resolveWinnerUserId,
  type GamePlayerRole,
  type GameRouteDeps,
  type PublicUsersMap,
} from '../lib/game-routes.js';
import {
  parseGameStateJson,
  toGameReactionDto,
  type InternalGameReaction,
} from '../lib/game-wager.js';
import { createRequireAuth } from '../plugins/auth.js';
import { truncatePushText } from '../push/service.js';
import {
  compareMatchesByFinishedDesc,
  computeCurrentPvpStreak,
  resolvePvpOutcome,
} from '../services/games/lobby-stats.js';

const SLUG = 'gomoku' as const;
const { routePrefix } = GAME_META[SLUG];
const REACTION_PUSH_COOLDOWN_MS = 15_000;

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

function parseState(row: GameMatchRow): GomokuInternalState {
  return parseGameStateJson<GomokuInternalState>(row.stateJson, SLUG);
}

function toGomokuDto(
  row: GameMatchRow,
  viewerId: string,
  usersMap: PublicUsersMap,
): GomokuMatchDto {
  const state = parseState(row);
  const myRole: GamePlayerRole = assertGameParticipant(SLUG, row, viewerId);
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

export function registerGomokuRoutes(app: FastifyInstance, deps: GameRouteDeps): void {
  const { db, env, hub, push } = deps;
  const now = deps.now ?? (() => Date.now());
  const requireAuth = createRequireAuth(db, env, now);
  const { limitMutation, limitCreate, limitReaction } = resolveGameRateLimitHooks({
    rateLimiters: deps.rateLimiters,
    now,
  });
  const canSendReactionPush = createReactionPushCooldown(REACTION_PUSH_COOLDOWN_MS);

  app.get(`${routePrefix}/matches`, { preHandler: [requireAuth] }, async (request) => {
    const userId = request.currentUser.id;
    const usersMap = loadPublicUsersMap(db);
    const rows = loadUserGameMatches(db, SLUG, userId);

    const activeMatches: GomokuMatchDto[] = [];
    const finishedRows: GameMatchRow[] = [];

    for (const row of rows) {
      if (row.status === 'playing') {
        activeMatches.push(toGomokuDto(row, userId, usersMap));
      } else if (row.status === 'finished') {
        finishedRows.push(row);
      }
    }

    finishedRows.sort(compareMatchesByFinishedDesc);

    // Статистику считаем напрямую по колонкам, без JSON.parse stateJson старых партий;
    // полные DTO собираем только для 12 последних завершённых матчей.
    let played = 0;
    let wins = 0;
    let pvpWins = 0;
    let pvpPlayed = 0;
    let pvpLosses = 0;
    let pvpDraws = 0;
    let botWins = 0;
    let botLosses = 0;
    let botDraws = 0;
    const pvpOutcomesDesc: Array<'win' | 'lose' | 'draw'> = [];
    const recentMatches: GomokuMatchDto[] = [];

    for (const row of finishedRows) {
      if (recentMatches.length < 12) {
        recentMatches.push(toGomokuDto(row, userId, usersMap));
      }
      played += 1;
      const outcome = resolvePvpOutcome(row.player1Id, row.winnerRole, userId, false) as
        'win' | 'lose' | 'draw';
      if (outcome === 'win') wins += 1;
      if (row.mode === 'pvp') {
        pvpPlayed += 1;
        pvpOutcomesDesc.push(outcome);
        if (outcome === 'win') pvpWins += 1;
        else if (outcome === 'lose') pvpLosses += 1;
        else pvpDraws += 1;
      } else if (outcome === 'win') {
        botWins += 1;
      } else if (outcome === 'lose') {
        botLosses += 1;
      } else {
        botDraws += 1;
      }
    }

    const response: GomokuListResponse = {
      activeMatches,
      recentMatches,
      pendingCount: activeMatches.filter((m) => m.isMyTurn).length,
      stats: {
        played,
        wins,
        pvpWins,
        pvpPlayed,
        pvpLosses,
        pvpDraws,
        pvpCurrentStreak: computeCurrentPvpStreak(pvpOutcomesDesc),
        botWins,
        botLosses,
        botDraws,
      },
    };
    return response;
  });

  app.get(`${routePrefix}/matches/:id`, { preHandler: [requireAuth] }, async (request) => {
    const { id } = gameIdParamSchema.parse(request.params);
    const { row } = loadParticipantGameMatch(db, SLUG, id, request.currentUser.id);
    const usersMap = loadPublicUsersMap(db);
    return { match: toGomokuDto(row, request.currentUser.id, usersMap) };
  });

  app.post(
    `${routePrefix}/matches`,
    { preHandler: [requireAuth, limitCreate] },
    async (request, reply) => {
      const input = createGomokuMatchSchema.parse(request.body);
      const userId = request.currentUser.id;
      const ts = now();
      const usersMap = loadPublicUsersMap(db);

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
      const created = db.transaction((tx) => {
        if (input.mode === 'pvp') {
          assertNoActivePvpMatch(tx, SLUG);
        }
        const player2Id = input.mode === 'pvp' ? requireGamePartnerId(tx, userId) : null;
        const row: GameMatchRow = {
          id,
          gameId: SLUG,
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
        };
        tx.insert(gameMatches).values(row).run();
        return row;
      });

      broadcastGameSync(hub, { actorId: userId, mode: input.mode });

      if (input.mode === 'pvp') {
        notifyGamePartner(push, {
          actorId: userId,
          slug: SLUG,
          matchId: id,
          body: cleanWager
            ? `${request.currentUser.name} приглашает в партию на желание: «${truncatePushText(cleanWager, 60)}»`
            : `${request.currentUser.name} начал(а) новую партию`,
        });
      }

      return reply.code(201).send({ match: toGomokuDto(created, userId, usersMap) });
    },
  );

  app.post(
    `${routePrefix}/matches/:id/move`,
    { preHandler: [requireAuth, limitMutation] },
    async (request) => {
      const { id } = gameIdParamSchema.parse(request.params);
      const input = gomokuMoveSchema.parse(request.body);
      const userId = request.currentUser.id;
      const ts = now();

      const { updated, nextStatus } = db.transaction((tx) => {
        const { row, role: myRole } = loadParticipantGameMatch(tx, SLUG, id, userId);
        if (row.status !== 'playing') {
          throw new HttpError(409, 'Партия уже завершена');
        }
        if (row.turnPlayer !== myRole) {
          throw new HttpError(409, 'Сейчас ход соперника');
        }

        const state = parseState(row);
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
        let winnerRole: GamePlayerRole | null = null;
        let finishedAt: number | null = null;
        let nextTurn: GamePlayerRole = myRole === 'p1' ? 'p2' : 'p1';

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
          if (!botCoord) {
            status = 'finished';
            state.isDraw = true;
            finishedAt = ts;
          } else {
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
              winnerRole = 'p2';
              finishedAt = ts;
            } else if (isGomokuBoardFull(state.board)) {
              status = 'finished';
              state.isDraw = true;
              finishedAt = ts;
            } else {
              nextTurn = 'p1';
            }
          }
        }

        const nextJson = JSON.stringify(state);
        tx.update(gameMatches)
          .set({
            status,
            winnerRole,
            turnPlayer: nextTurn,
            stateJson: nextJson,
            updatedAt: ts,
            finishedAt,
          })
          .where(eq(gameMatches.id, id))
          .run();

        const nextRow: GameMatchRow = {
          ...row,
          status,
          winnerRole,
          turnPlayer: nextTurn,
          stateJson: nextJson,
          updatedAt: ts,
          finishedAt,
        };
        return { updated: nextRow, nextStatus: status };
      });

      broadcastGameSync(hub, {
        actorId: userId,
        mode: updated.mode,
        finished: nextStatus === 'finished',
      });

      if (updated.mode === 'pvp') {
        notifyGamePartner(push, {
          actorId: userId,
          slug: SLUG,
          matchId: updated.id,
          body:
            nextStatus === 'finished'
              ? `${request.currentUser.name} завершил(а) партию — посмотри итог`
              : `${request.currentUser.name} сделал(а) ход — твоя очередь`,
          ...(nextStatus === 'finished' ? { tagSuffix: 'finish' } : {}),
        });
      }

      return { match: toGomokuDto(updated, userId, loadPublicUsersMap(db)) };
    },
  );

  app.post(
    `${routePrefix}/matches/:id/abandon`,
    { preHandler: [requireAuth, limitMutation] },
    async (request) => {
      const { id } = gameIdParamSchema.parse(request.params);
      const userId = request.currentUser.id;
      const ts = now();

      const { updated, changed } = db.transaction((tx) => {
        const { row, role } = loadParticipantGameMatch(tx, SLUG, id, userId);
        if (row.status === 'finished' || row.status === 'abandoned') {
          return { updated: row, changed: false };
        }

        const state = parseState(row);
        const noMovesYet = state.moveCount === 0;
        const nextStatus: GomokuStatus = noMovesYet ? 'abandoned' : 'finished';
        const winnerRole: GamePlayerRole | null = noMovesYet ? null : otherGameRole(role);
        if (winnerRole) {
          state.winnerSymbol = winnerRole === 'p1' ? 1 : 2;
        }
        const nextJson = noMovesYet ? row.stateJson : JSON.stringify(state);

        tx.update(gameMatches)
          .set({
            status: nextStatus,
            winnerRole,
            ...(noMovesYet ? {} : { stateJson: nextJson }),
            updatedAt: ts,
            finishedAt: ts,
          })
          .where(eq(gameMatches.id, id))
          .run();

        const nextRow: GameMatchRow = {
          ...row,
          status: nextStatus,
          winnerRole,
          stateJson: nextJson,
          updatedAt: ts,
          finishedAt: ts,
        };
        return { updated: nextRow, changed: true };
      });

      if (changed) {
        broadcastGameSync(hub, {
          actorId: userId,
          mode: updated.mode,
          finished: updated.status === 'finished',
        });
        if (updated.mode === 'pvp') {
          notifyGamePartner(push, {
            actorId: userId,
            slug: SLUG,
            matchId: updated.id,
            body:
              updated.status === 'finished'
                ? `${request.currentUser.name} сдался(ась) — победа за тобой!`
                : `${request.currentUser.name} отменил(а) партию до первого хода`,
            tagSuffix: 'finish',
          });
        }
      }

      return { match: toGomokuDto(updated, userId, loadPublicUsersMap(db)) };
    },
  );

  app.post(
    `${routePrefix}/matches/:id/reaction`,
    { preHandler: [requireAuth, limitReaction] },
    async (request) => {
      const { id } = gameIdParamSchema.parse(request.params);
      const { text } = gameReactionInputSchema.parse(request.body);
      const updated = executeGameReaction({
        db,
        hub,
        push,
        slug: SLUG,
        matchId: id,
        userId: request.currentUser.id,
        actorName: request.currentUser.name,
        text,
        timestamp: now(),
        requirePvp: true,
        parseState,
        setReaction: (state, role, msg, ts) => {
          state.lastReaction = { by: role, text: msg, at: ts };
        },
        pushOnPvp: { canSend: canSendReactionPush },
      });
      return { match: toGomokuDto(updated, request.currentUser.id, loadPublicUsersMap(db)) };
    },
  );

  app.post(
    `${routePrefix}/matches/:id/claim-wager`,
    { preHandler: [requireAuth, limitMutation] },
    async (request, reply) => {
      const { id } = gameIdParamSchema.parse(request.params);
      const { updatedRow, couponId } = executeClaimGameWager({
        db,
        hub,
        push,
        slug: SLUG,
        matchId: id,
        userId: request.currentUser.id,
        actorName: request.currentUser.name,
        timestamp: now(),
        parseState,
      });
      return reply.code(201).send({
        match: toGomokuDto(updatedRow, request.currentUser.id, loadPublicUsersMap(db)),
        couponId,
      });
    },
  );

  app.post(
    `${routePrefix}/matches/:id/rematch`,
    { preHandler: [requireAuth, limitCreate] },
    async (request, reply) => {
      const { id } = gameIdParamSchema.parse(request.params);
      const userId = request.currentUser.id;
      const { match, createdNew } = executeGameRematch({
        db,
        hub,
        push,
        slug: SLUG,
        matchId: id,
        userId,
        actorName: request.currentUser.name,
        timestamp: now(),
        allowAbandoned: true,
        parseState,
        pushBody: `${request.currentUser.name} зовёт на реванш!`,
        createRematchRow: (tx, { prevRow, prevState, timestamp }) => {
          // Swap who goes first in PvP rematch; wager is always reset to null
          const nextP1 =
            prevRow.mode === 'pvp'
              ? (prevRow.player2Id ?? requireGamePartnerId(tx, prevRow.player1Id))
              : prevRow.player1Id;
          const nextP2 = prevRow.mode === 'pvp' ? prevRow.player1Id : null;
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
            wager: null,
            wagerCouponId: null,
            lastReaction: null,
            rematchMatchId: null,
          };

          const created: GameMatchRow = {
            id: generateId('gm'),
            gameId: SLUG,
            mode: prevRow.mode,
            status: 'playing',
            player1Id: nextP1,
            player2Id: nextP2,
            turnPlayer: 'p1',
            winnerRole: null,
            stateJson: JSON.stringify(nextState),
            createdAt: timestamp,
            updatedAt: timestamp,
            finishedAt: null,
          };
          tx.insert(gameMatches).values(created).run();
          return created;
        },
      });

      return reply
        .code(createdNew ? 201 : 200)
        .send({ match: toGomokuDto(match, userId, loadPublicUsersMap(db)) });
    },
  );
}
