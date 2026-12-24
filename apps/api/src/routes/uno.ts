/**
 * Серверные маршруты «УНО» (`/api/games/uno-deluxe/*`).
 * Доменная логика и Zero-Card-Leak санитайзер вынесены в `services/games/uno.ts`.
 */
import {
  createUnoMatchSchema,
  playUnoCardSchema,
  pluralizeRu,
  UNO_COLOR_LABELS,
  unoCallSchema,
  unoReactionSchema,
  type UnoMatchStatus,
  type UnoMode,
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
  loadUserGameMatches,
  loadParticipantGameMatch,
  loadPublicUsersMap,
  notifyGamePartner,
  otherGameRole,
  requireGamePartnerId,
  resolveGameRateLimitHooks,
  type GamePlayerRole,
  type GameRouteDeps,
} from '../lib/game-routes.js';
import { createRequireAuth } from '../plugins/auth.js';
import { truncatePushText } from '../push/service.js';
import {
  applyPlayCards,
  applyUnoCall,
  applyUnoDraw,
  applyUnoPass,
  buildUnoListResponse,
  getUnoHand,
  insertNewUnoMatch,
  maybeRunUnoBotAfterHuman,
  parseUnoState,
  sanitizeUnoStateForUser,
  UNO_SLUG,
} from '../services/games/uno.js';

const SLUG = UNO_SLUG;
const { routePrefix, title: GAME_TITLE } = GAME_META[SLUG];
const REACTION_PUSH_COOLDOWN_MS = 15_000;

export function registerUnoRoutes(app: FastifyInstance, deps: GameRouteDeps): void {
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

    return buildUnoListResponse(rows, userId, usersMap);
  });

  app.post(
    `${routePrefix}/matches`,
    { preHandler: [requireAuth, limitCreate] },
    async (request, reply) => {
      const body = createUnoMatchSchema.parse(request.body);
      const userId = request.currentUser.id;
      const wager = body.mode === 'pvp' && body.wager?.trim() ? body.wager.trim() : null;

      const { row, partnerId } = db.transaction((tx) => {
        const resolvedPartnerId =
          body.mode === 'pvp'
            ? requireGamePartnerId(
                tx,
                userId,
                'Второй пользователь ещё не создан — пока можно играть с ботом',
              )
            : null;
        const created = insertNewUnoMatch(tx, {
          creatorId: userId,
          mode: body.mode,
          rules: body.rules,
          wager,
          partnerId: resolvedPartnerId,
          timestamp: now(),
        });
        return { row: created, partnerId: resolvedPartnerId };
      });

      broadcastGameSync(hub, { actorId: userId, mode: body.mode });

      if (body.mode === 'pvp' && partnerId) {
        const rulesText = body.rules === 'stack' ? ' (Цепочка +2/+4)' : '';
        notifyGamePartner(push, {
          actorId: userId,
          slug: SLUG,
          matchId: row.id,
          title: `${GAME_TITLE}${rulesText}`,
          body: wager
            ? `${request.currentUser.name} приглашает в ${GAME_TITLE} на желание: «${truncatePushText(wager, 60)}»`
            : `${request.currentUser.name} начал(а) партию в ${GAME_TITLE}!`,
        });
      }

      return reply.code(201).send({
        match: sanitizeUnoStateForUser(row, userId, loadPublicUsersMap(db)),
      });
    },
  );

  app.get(`${routePrefix}/matches/:id`, { preHandler: [requireAuth] }, async (request) => {
    const { id } = gameIdParamSchema.parse(request.params);
    const { row } = loadParticipantGameMatch(db, SLUG, id, request.currentUser.id);
    return {
      match: sanitizeUnoStateForUser(row, request.currentUser.id, loadPublicUsersMap(db)),
    };
  });

  app.post(
    `${routePrefix}/matches/:id/play`,
    { preHandler: [requireAuth, limitMutation] },
    async (request) => {
      const { id } = gameIdParamSchema.parse(request.params);
      const body = playUnoCardSchema.parse(request.body);
      const userId = request.currentUser.id;

      const { updated, state, role, nextTurn, status, botSteps, botReplayStart } = db.transaction(
        (tx) => {
          const { row, role: r } = loadParticipantGameMatch(tx, SLUG, id, userId);
          if (row.status !== 'playing') throw new HttpError(409, 'Матч уже завершён');
          if (row.turnPlayer !== r) throw new HttpError(409, 'Сейчас ход соперника');

          const st = parseUnoState(row);
          const ts = now();
          const res = applyPlayCards(
            st,
            r,
            request.currentUser.name,
            body.cardIds,
            body.chosenColor,
            body.callUno,
            ts,
          );

          const resolved = maybeRunUnoBotAfterHuman({
            state: st,
            mode: row.mode,
            status: res.finished ? 'finished' : 'playing',
            nextTurn: res.nextTurn,
            winnerRole: res.finished ? r : null,
            finishedAt: res.finished ? ts : null,
            ts,
          });

          const nextRow: GameMatchRow = {
            ...row,
            status: resolved.status,
            turnPlayer: resolved.nextTurn,
            winnerRole: resolved.winnerRole,
            stateJson: JSON.stringify(st),
            updatedAt: resolved.updatedAt,
            finishedAt: resolved.finishedAt,
          };
          tx.update(gameMatches)
            .set({
              status: nextRow.status,
              turnPlayer: nextRow.turnPlayer,
              winnerRole: nextRow.winnerRole,
              stateJson: nextRow.stateJson,
              updatedAt: nextRow.updatedAt,
              finishedAt: nextRow.finishedAt,
            })
            .where(eq(gameMatches.id, row.id))
            .run();

          return {
            updated: nextRow,
            state: st,
            role: r,
            nextTurn: resolved.nextTurn,
            status: resolved.status,
            botSteps: resolved.botSteps,
            botReplayStart: resolved.botReplayStart,
          };
        },
      );

      broadcastGameSync(hub, {
        actorId: userId,
        mode: updated.mode,
        finished: status === 'finished',
      });

      if (updated.mode === 'pvp') {
        if (status === 'finished') {
          notifyGamePartner(push, {
            actorId: userId,
            slug: SLUG,
            matchId: updated.id,
            title: `${GAME_TITLE} — партия завершена`,
            body: `${request.currentUser.name} завершил(а) партию в ${GAME_TITLE} — посмотри результат`,
            tagSuffix: 'finish',
          });
        } else if (nextTurn !== role) {
          const myLeft = getUnoHand(state, role).length;
          const unoHint = myLeft === 1 && state.unoDeclared[role] ? ' (УНО!)' : '';
          notifyGamePartner(push, {
            actorId: userId,
            slug: SLUG,
            matchId: updated.id,
            title: `Ваш ход в ${GAME_TITLE}`,
            body: `${request.currentUser.name} сделал(а) ход${unoHint} — активный цвет: ${UNO_COLOR_LABELS[state.activeColor]}`,
          });
        }
      }

      return {
        botSteps,
        botReplayStart,
        match: sanitizeUnoStateForUser(updated, userId, loadPublicUsersMap(db)),
      };
    },
  );

  app.post(
    `${routePrefix}/matches/:id/draw`,
    { preHandler: [requireAuth, limitMutation] },
    async (request) => {
      const { id } = gameIdParamSchema.parse(request.params);
      const userId = request.currentUser.id;

      const {
        updated,
        role,
        nextTurn,
        drawnCard,
        canPlayDrawn,
        drawnCount,
        botSteps,
        botReplayStart,
      } = db.transaction((tx) => {
        const { row, role: r } = loadParticipantGameMatch(tx, SLUG, id, userId);
        if (row.status !== 'playing') throw new HttpError(409, 'Матч уже завершён');
        if (row.turnPlayer !== r) throw new HttpError(409, 'Сейчас ход соперника');

        const st = parseUnoState(row);
        const ts = now();
        const drawn = applyUnoDraw({
          state: st,
          role: r,
          actorName: request.currentUser.name,
          ts,
        });

        const resolved = maybeRunUnoBotAfterHuman({
          state: st,
          mode: row.mode,
          status: 'playing',
          nextTurn: drawn.nextTurn,
          winnerRole: null,
          finishedAt: null,
          ts,
        });

        const nextRow: GameMatchRow = {
          ...row,
          status: resolved.status,
          turnPlayer: resolved.nextTurn,
          winnerRole: resolved.winnerRole,
          stateJson: JSON.stringify(st),
          updatedAt: resolved.updatedAt,
          finishedAt: resolved.finishedAt,
        };
        tx.update(gameMatches)
          .set({
            status: nextRow.status,
            turnPlayer: nextRow.turnPlayer,
            winnerRole: nextRow.winnerRole,
            stateJson: nextRow.stateJson,
            updatedAt: nextRow.updatedAt,
            finishedAt: nextRow.finishedAt,
          })
          .where(eq(gameMatches.id, row.id))
          .run();

        return {
          updated: nextRow,
          role: r,
          nextTurn: resolved.nextTurn,
          drawnCard: drawn.drawnCard,
          canPlayDrawn: drawn.canPlayDrawn,
          drawnCount: drawn.drawnCount,
          botSteps: resolved.botSteps,
          botReplayStart: resolved.botReplayStart,
        };
      });

      broadcastGameSync(hub, {
        actorId: userId,
        mode: updated.mode,
        finished: updated.status === 'finished',
      });

      if (updated.mode === 'pvp' && nextTurn !== role) {
        notifyGamePartner(push, {
          actorId: userId,
          slug: SLUG,
          matchId: updated.id,
          title: `Ваш ход в ${GAME_TITLE}`,
          body:
            drawnCount === 0
              ? `${request.currentUser.name} не смог(ла) добрать карту — колода пуста. Теперь ваш ход.`
              : `${request.currentUser.name} добрал(а) ${drawnCount} ${pluralizeRu(drawnCount, 'карту', 'карты', 'карт')} — теперь ваш ход!`,
        });
      }

      return {
        drawnCard,
        canPlayDrawn,
        botSteps,
        botReplayStart,
        match: sanitizeUnoStateForUser(updated, userId, loadPublicUsersMap(db)),
      };
    },
  );

  app.post(
    `${routePrefix}/matches/:id/pass`,
    { preHandler: [requireAuth, limitMutation] },
    async (request) => {
      const { id } = gameIdParamSchema.parse(request.params);
      const userId = request.currentUser.id;

      const { updated, botSteps, botReplayStart } = db.transaction((tx) => {
        const { row, role } = loadParticipantGameMatch(tx, SLUG, id, userId);
        if (row.status !== 'playing') throw new HttpError(409, 'Матч уже завершён');
        if (row.turnPlayer !== role) throw new HttpError(409, 'Сейчас ход соперника');

        const st = parseUnoState(row);
        const ts = now();
        const afterPassTurn = applyUnoPass({
          state: st,
          role,
          actorName: request.currentUser.name,
          ts,
        });

        const resolved = maybeRunUnoBotAfterHuman({
          state: st,
          mode: row.mode,
          status: 'playing',
          nextTurn: afterPassTurn,
          winnerRole: null,
          finishedAt: null,
          ts,
        });

        const nextRow: GameMatchRow = {
          ...row,
          status: resolved.status,
          turnPlayer: resolved.nextTurn,
          winnerRole: resolved.winnerRole,
          stateJson: JSON.stringify(st),
          updatedAt: resolved.updatedAt,
          finishedAt: resolved.finishedAt,
        };
        tx.update(gameMatches)
          .set({
            status: nextRow.status,
            turnPlayer: nextRow.turnPlayer,
            winnerRole: nextRow.winnerRole,
            stateJson: nextRow.stateJson,
            updatedAt: nextRow.updatedAt,
            finishedAt: nextRow.finishedAt,
          })
          .where(eq(gameMatches.id, row.id))
          .run();

        return {
          updated: nextRow,
          botSteps: resolved.botSteps,
          botReplayStart: resolved.botReplayStart,
        };
      });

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
          title: `Ваш ход в ${GAME_TITLE}`,
          body: `${request.currentUser.name} спасовал(а) — теперь ваш ход!`,
        });
      }

      return {
        botSteps,
        botReplayStart,
        match: sanitizeUnoStateForUser(updated, userId, loadPublicUsersMap(db)),
      };
    },
  );

  app.post(
    `${routePrefix}/matches/:id/uno`,
    { preHandler: [requireAuth, limitMutation] },
    async (request) => {
      const { id } = gameIdParamSchema.parse(request.params);
      const body = unoCallSchema.parse(request.body);
      const userId = request.currentUser.id;

      const { updated, caughtCardCount } = db.transaction((tx) => {
        const { row, role } = loadParticipantGameMatch(tx, SLUG, id, userId);
        if (row.status !== 'playing') throw new HttpError(409, 'Матч уже завершён');

        const st = parseUnoState(row);
        const ts = now();
        const caughtCardCount = applyUnoCall({
          state: st,
          role,
          actorName: request.currentUser.name,
          action: body.action,
          ts,
        });

        const nextJson = JSON.stringify(st);
        // Preserve row.updatedAt so UNO declare/catch does not reset turn timers,
        // nudge cooldown, or fire false "your turn" live toasts.
        tx.update(gameMatches).set({ stateJson: nextJson }).where(eq(gameMatches.id, row.id)).run();

        return { updated: { ...row, stateJson: nextJson }, caughtCardCount };
      });

      broadcastGameSync(hub, { actorId: userId, mode: updated.mode });

      if (updated.mode === 'pvp') {
        notifyGamePartner(push, {
          actorId: userId,
          slug: SLUG,
          matchId: updated.id,
          title:
            body.action === 'declare'
              ? `${GAME_TITLE}: УНО!`
              : `${GAME_TITLE}: поймали на УНО! (+${caughtCardCount})`,
          body:
            body.action === 'declare'
              ? `${request.currentUser.name} крикнул(а) «УНО!» — осталась 1 карта`
              : `${request.currentUser.name} поймал(а) вас на «УНО!» — штраф +${caughtCardCount} ${pluralizeRu(caughtCardCount, 'карту', 'карты', 'карт')}`,
          tagSuffix: 'uno',
        });
      }

      return {
        match: sanitizeUnoStateForUser(updated, userId, loadPublicUsersMap(db)),
      };
    },
  );

  app.post(
    `${routePrefix}/matches/:id/reaction`,
    { preHandler: [requireAuth, limitReaction] },
    async (request) => {
      const { id } = gameIdParamSchema.parse(request.params);
      const body = unoReactionSchema.parse(request.body);
      const updated = executeGameReaction({
        db,
        hub,
        push,
        slug: SLUG,
        matchId: id,
        userId: request.currentUser.id,
        actorName: request.currentUser.name,
        text: body.text,
        timestamp: now(),
        requirePvp: true,
        parseState: parseUnoState,
        setReaction: (state, role, text, at) => {
          state.lastReaction = { by: role, text, at };
        },
        pushOnPvp: { canSend: canSendReactionPush },
      });

      return {
        match: sanitizeUnoStateForUser(updated, request.currentUser.id, loadPublicUsersMap(db)),
      };
    },
  );

  app.post(
    `${routePrefix}/matches/:id/surrender`,
    { preHandler: [requireAuth, limitMutation] },
    async (request) => {
      const { id } = gameIdParamSchema.parse(request.params);
      const userId = request.currentUser.id;

      const { updated, changed } = db.transaction((tx) => {
        const { row, role } = loadParticipantGameMatch(tx, SLUG, id, userId);
        if (row.status === 'finished' || row.status === 'abandoned') {
          return { updated: row, changed: false };
        }

        const state = parseUnoState(row);
        const ts = now();
        const noMovesYet = state.moveCount === 0 && state.drawnCardId === null;
        const nextStatus: UnoMatchStatus = noMovesYet ? 'abandoned' : 'finished';
        const winnerRole: GamePlayerRole | null = noMovesYet ? null : otherGameRole(role);

        const nextRow: GameMatchRow = {
          ...row,
          status: nextStatus,
          winnerRole,
          updatedAt: ts,
          finishedAt: ts,
        };
        tx.update(gameMatches)
          .set({
            status: nextRow.status,
            winnerRole: nextRow.winnerRole,
            updatedAt: nextRow.updatedAt,
            finishedAt: nextRow.finishedAt,
          })
          .where(eq(gameMatches.id, row.id))
          .run();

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

      return {
        match: sanitizeUnoStateForUser(updated, userId, loadPublicUsersMap(db)),
      };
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
        parseState: parseUnoState,
        pushTitle: `Реванш в ${GAME_TITLE}!`,
        pushBody: `${request.currentUser.name} предлагает реванш в ${GAME_TITLE}`,
        createRematchRow: (tx, { prevRow, prevState, role, timestamp }) => {
          const partnerId =
            prevRow.mode === 'pvp'
              ? ((role === 'p1' ? prevRow.player2Id : prevRow.player1Id) ??
                requireGamePartnerId(tx, userId))
              : null;
          return insertNewUnoMatch(tx, {
            creatorId: userId,
            mode: prevRow.mode as UnoMode,
            rules: prevState.rules,
            wager: null,
            partnerId,
            timestamp,
          });
        },
      });

      return reply.code(createdNew ? 201 : 200).send({
        match: sanitizeUnoStateForUser(match, userId, loadPublicUsersMap(db)),
      });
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
        parseState: parseUnoState,
      });

      return reply.code(201).send({
        couponId,
        match: sanitizeUnoStateForUser(updatedRow, request.currentUser.id, loadPublicUsersMap(db)),
      });
    },
  );
}
