import {
  createBattleshipMatchSchema,
  fireShotSchema,
  generateRandomFleet,
  sendReactionSchema,
  submitFleetSchema,
  validateFleetPlacement,
  type BattleshipMode,
  type BattleshipStatus,
} from '@budget/shared';
import { eq } from 'drizzle-orm';
import { type FastifyInstance } from 'fastify';
import { gameMatches, type GameMatchRow } from '../db/schema.js';
import { HttpError } from '../lib/errors.js';
import {
  broadcastGameSync,
  createReactionPushCooldown,
  executeClaimGameWager,
  executeGameReaction,
  executeGameRematch,
  GAME_META,
  gameIdParamSchema,
  getGameRole,
  loadParticipantGameMatch,
  loadPublicUsersMap,
  loadUserGameMatches,
  notifyGamePartner,
  otherGameRole,
  resolveGameRateLimitHooks,
  type GameRouteDeps,
} from '../lib/game-routes.js';
import { createRequireAuth } from '../plugins/auth.js';
import { truncatePushText } from '../push/service.js';
import {
  applyBattleshipShot,
  BATTLESHIP_SLUG,
  buildBattleshipListResponse,
  computeSalvoCount,
  insertNewBattleshipMatch,
  isBattleshipBotMode,
  parseBattleshipState,
  sanitizeBattleshipStateForUser,
} from '../services/games/battleship.js';

const SLUG = BATTLESHIP_SLUG;
const { routePrefix } = GAME_META[SLUG];
const REACTION_PUSH_COOLDOWN_MS = 15_000;

export function registerBattleshipRoutes(app: FastifyInstance, deps: GameRouteDeps): void {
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
    const usersById = loadPublicUsersMap(db);
    const rows = loadUserGameMatches(db, SLUG, userId);

    return buildBattleshipListResponse(rows, userId, request.currentUser.name, usersById);
  });

  app.post(
    `${routePrefix}/matches`,
    { preHandler: [requireAuth, limitCreate] },
    async (request, reply) => {
      const { mode, rules, wager } = createBattleshipMatchSchema.parse(request.body);
      const userId = request.currentUser.id;
      const timestamp = now();
      const isBot = isBattleshipBotMode(mode);
      const botFleet = isBot ? generateRandomFleet() : null;

      const created = db.transaction((tx) =>
        insertNewBattleshipMatch(tx, { userId, mode, rules, wager, timestamp, botFleet }),
      );
      const cleanWager = !isBot && wager.trim() ? wager.trim() : null;

      broadcastGameSync(hub, { actorId: userId, mode });

      if (!isBot) {
        notifyGamePartner(push, {
          actorId: userId,
          slug: SLUG,
          matchId: created.id,
          body: cleanWager
            ? `${request.currentUser.name} приглашает в партию на желание: «${truncatePushText(cleanWager, 60)}»`
            : `${request.currentUser.name} приглашает в партию — расставь корабли`,
        });
      }

      return reply.code(201).send({
        match: sanitizeBattleshipStateForUser(created, userId, loadPublicUsersMap(db)),
      });
    },
  );

  app.get(`${routePrefix}/matches/:id`, { preHandler: [requireAuth] }, async (request) => {
    const { id } = gameIdParamSchema.parse(request.params);
    const userId = request.currentUser.id;
    const { row } = loadParticipantGameMatch(db, SLUG, id, userId);

    return {
      match: sanitizeBattleshipStateForUser(row, userId, loadPublicUsersMap(db)),
    };
  });

  app.post(
    `${routePrefix}/matches/:id/fleet`,
    { preHandler: [requireAuth, limitMutation] },
    async (request) => {
      const { id } = gameIdParamSchema.parse(request.params);
      const { ships } = submitFleetSchema.parse(request.body);
      const userId = request.currentUser.id;
      const timestamp = now();

      const validation = validateFleetPlacement(ships);
      if (!validation.valid) {
        throw new HttpError(400, validation.error ?? 'Некорректная расстановка кораблей');
      }

      const updatedRow = db.transaction((tx) => {
        const { row, role } = loadParticipantGameMatch(tx, SLUG, id, userId);
        if (row.status !== 'setup') {
          throw new HttpError(409, 'Расстановка кораблей уже завершена');
        }

        const state = parseBattleshipState(row);
        const myBoard = role === 'p1' ? state.p1 : state.p2;
        if (myBoard.ready) {
          throw new HttpError(409, 'Ваш флот уже подтверждён');
        }

        myBoard.ships = ships;
        myBoard.ready = true;

        const bothReady = state.p1.ready && state.p2.ready;
        const nextStatus: BattleshipStatus = bothReady ? 'playing' : 'setup';
        if (bothReady) {
          const firstBoard = row.turnPlayer === 'p2' ? state.p2 : state.p1;
          const targetBoard = row.turnPlayer === 'p2' ? state.p1 : state.p2;
          state.shotsLeftInTurn =
            state.rules === 'salvo' ? computeSalvoCount(firstBoard, targetBoard) : 1;
        }

        const nextJson = JSON.stringify(state);
        tx.update(gameMatches)
          .set({ status: nextStatus, stateJson: nextJson, updatedAt: timestamp })
          .where(eq(gameMatches.id, id))
          .run();

        return { ...row, status: nextStatus, stateJson: nextJson, updatedAt: timestamp };
      });

      broadcastGameSync(hub, { actorId: userId, mode: updatedRow.mode });

      if (updatedRow.mode === 'pvp') {
        const myRole = getGameRole(updatedRow, userId);
        if (updatedRow.status === 'playing' && updatedRow.turnPlayer !== myRole) {
          notifyGamePartner(push, {
            actorId: userId,
            slug: SLUG,
            matchId: updatedRow.id,
            body: `${request.currentUser.name} расставил(а) корабли — твой первый выстрел!`,
          });
        } else if (updatedRow.status === 'setup') {
          notifyGamePartner(push, {
            actorId: userId,
            slug: SLUG,
            matchId: updatedRow.id,
            body: `${request.currentUser.name} готов(а) к бою — расставь корабли`,
          });
        }
      }

      return {
        match: sanitizeBattleshipStateForUser(updatedRow, userId, loadPublicUsersMap(db)),
      };
    },
  );

  app.post(
    `${routePrefix}/matches/:id/shot`,
    { preHandler: [requireAuth, limitMutation] },
    async (request) => {
      const { id } = gameIdParamSchema.parse(request.params);
      const { x, y } = fireShotSchema.parse(request.body);
      const userId = request.currentUser.id;
      const timestamp = now();

      const { updatedRow, shotResult, botShots } = db.transaction((tx) => {
        const { row, role } = loadParticipantGameMatch(tx, SLUG, id, userId);
        if (row.status !== 'playing') {
          throw new HttpError(409, 'Матч сейчас не в фазе боя');
        }
        if (row.turnPlayer !== role) {
          throw new HttpError(409, 'Сейчас ход соперника');
        }

        const state = parseBattleshipState(row);
        const outcome = applyBattleshipShot({ state, mode: row.mode, role, x, y, timestamp });
        const nextJson = JSON.stringify(state);

        tx.update(gameMatches)
          .set({
            status: outcome.nextStatus,
            turnPlayer: outcome.nextTurn,
            winnerRole: outcome.winnerRole,
            stateJson: nextJson,
            updatedAt: timestamp,
            finishedAt: outcome.finishedAt,
          })
          .where(eq(gameMatches.id, id))
          .run();

        const nextRow: GameMatchRow = {
          ...row,
          status: outcome.nextStatus,
          turnPlayer: outcome.nextTurn,
          winnerRole: outcome.winnerRole,
          stateJson: nextJson,
          updatedAt: timestamp,
          finishedAt: outcome.finishedAt,
        };
        return { updatedRow: nextRow, shotResult: outcome.shotResult, botShots: outcome.botShots };
      });

      broadcastGameSync(hub, {
        actorId: userId,
        mode: updatedRow.mode,
        finished: updatedRow.status === 'finished',
      });

      if (updatedRow.mode === 'pvp') {
        const myRole = getGameRole(updatedRow, userId);
        if (updatedRow.status === 'finished') {
          notifyGamePartner(push, {
            actorId: userId,
            slug: SLUG,
            matchId: updatedRow.id,
            body: `${request.currentUser.name} завершил(а) бой — посмотри результат`,
            tagSuffix: 'finish',
          });
        } else if (updatedRow.turnPlayer !== myRole) {
          notifyGamePartner(push, {
            actorId: userId,
            slug: SLUG,
            matchId: updatedRow.id,
            body: `${request.currentUser.name} сделал(а) ход — твоя очередь`,
          });
        }
      }

      return {
        result: shotResult,
        botShots,
        match: sanitizeBattleshipStateForUser(updatedRow, userId, loadPublicUsersMap(db)),
      };
    },
  );

  app.post(
    `${routePrefix}/matches/:id/reaction`,
    { preHandler: [requireAuth, limitReaction] },
    async (request) => {
      const { id } = gameIdParamSchema.parse(request.params);
      const { text } = sendReactionSchema.parse(request.body);
      const updatedRow = executeGameReaction({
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
        parseState: parseBattleshipState,
        setReaction: (state, role, msg, ts) => {
          state.lastReaction = { shooter: role, text: msg, ts };
        },
        pushOnPvp: { canSend: canSendReactionPush },
      });

      return {
        match: sanitizeBattleshipStateForUser(
          updatedRow,
          request.currentUser.id,
          loadPublicUsersMap(db),
        ),
      };
    },
  );

  app.post(
    `${routePrefix}/matches/:id/rematch`,
    { preHandler: [requireAuth, limitCreate] },
    async (request, reply) => {
      const { id } = gameIdParamSchema.parse(request.params);
      const userId = request.currentUser.id;
      const { row: previousRow } = loadParticipantGameMatch(db, SLUG, id, userId);
      const rematchBotFleet = isBattleshipBotMode(previousRow.mode) ? generateRandomFleet() : null;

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
        parseState: parseBattleshipState,
        pushTitle: GAME_META[SLUG].title,
        createRematchRow: (tx, { prevRow, prevState, timestamp }) =>
          insertNewBattleshipMatch(tx, {
            userId,
            mode: prevRow.mode as BattleshipMode,
            rules: prevState.rules ?? 'classic',
            wager: null,
            timestamp,
            botFleet: isBattleshipBotMode(prevRow.mode as BattleshipMode) ? rematchBotFleet : null,
          }),
      });

      return reply.code(createdNew ? 201 : 200).send({
        match: sanitizeBattleshipStateForUser(match, userId, loadPublicUsersMap(db)),
      });
    },
  );

  app.post(
    `${routePrefix}/matches/:id/surrender`,
    { preHandler: [requireAuth, limitMutation] },
    async (request) => {
      const { id } = gameIdParamSchema.parse(request.params);
      const userId = request.currentUser.id;
      const timestamp = now();

      const { updatedRow, changed } = db.transaction((tx) => {
        const { row, role } = loadParticipantGameMatch(tx, SLUG, id, userId);
        if (row.status === 'finished' || row.status === 'abandoned') {
          return { updatedRow: row, changed: false };
        }

        const nextStatus: BattleshipStatus = row.status === 'playing' ? 'finished' : 'abandoned';
        const winnerRole = row.status === 'playing' ? otherGameRole(role) : null;

        tx.update(gameMatches)
          .set({ status: nextStatus, winnerRole, updatedAt: timestamp, finishedAt: timestamp })
          .where(eq(gameMatches.id, id))
          .run();

        return {
          updatedRow: {
            ...row,
            status: nextStatus,
            winnerRole,
            updatedAt: timestamp,
            finishedAt: timestamp,
          },
          changed: true,
        };
      });

      if (changed) {
        broadcastGameSync(hub, {
          actorId: userId,
          mode: updatedRow.mode,
          finished: updatedRow.status === 'finished',
        });
        if (updatedRow.mode === 'pvp') {
          notifyGamePartner(push, {
            actorId: userId,
            slug: SLUG,
            matchId: updatedRow.id,
            body:
              updatedRow.status === 'finished'
                ? `${request.currentUser.name} сдался(ась) — победа за тобой!`
                : `${request.currentUser.name} отменил(а) партию до начала боя`,
            tagSuffix: 'finish',
          });
        }
      }

      return {
        match: sanitizeBattleshipStateForUser(updatedRow, userId, loadPublicUsersMap(db)),
      };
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
        parseState: parseBattleshipState,
        setClaimedFlag: true,
      });

      return reply.code(201).send({
        couponId,
        match: sanitizeBattleshipStateForUser(
          updatedRow,
          request.currentUser.id,
          loadPublicUsersMap(db),
        ),
      });
    },
  );
}
