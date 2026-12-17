import {
  createQuizMatchSchema,
  gameReactionInputSchema,
  getQuizVerdict,
  scoreQuizAttempt,
  submitQuizAnswersSchema,
  type QuizListResponse,
  type QuizMatchDto,
  type QuizMode,
  type QuizStatus,
} from '@budget/shared';
import { eq } from 'drizzle-orm';
import { type FastifyInstance } from 'fastify';
import { gameMatches, type GameMatchRow } from '../db/schema.js';
import { generateId } from '../lib/crypto.js';
import { HttpError } from '../lib/errors.js';
import {
  broadcastGameSync,
  executeClaimGameWager,
  executeGameReaction,
  GAME_META,
  gameIdParamSchema,
  loadParticipantGameMatch,
  loadPublicUsersMap,
  loadUserGameMatches,
  notifyGamePartner,
  requireGamePartnerId,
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

const SLUG = 'quiz' as const;
const { routePrefix } = GAME_META[SLUG];

interface QuizInternalQuestion {
  prompt: string;
  options: string[];
  correctIndex: number;
}

interface QuizInternalState {
  mode?: QuizMode;
  title: string;
  questions: QuizInternalQuestion[];
  answers: number[] | null;
  correctCount: number | null;
  percent: number | null;
  wager?: string | null;
  wagerCouponId?: string | null;
  lastReaction?: InternalGameReaction | null;
}

function parseState(row: GameMatchRow): QuizInternalState {
  return parseGameStateJson<QuizInternalState>(row.stateJson, SLUG);
}

function toQuizDto(row: GameMatchRow, viewerId: string, usersMap: PublicUsersMap): QuizMatchDto {
  const state = parseState(row);
  const role: 'author' | 'guesser' = row.player1Id === viewerId ? 'author' : 'guesser';
  const myRole: GamePlayerRole = row.player1Id === viewerId ? 'p1' : 'p2';
  const isPlaying = row.status === 'playing';
  const revealAnswers = role === 'author' || !isPlaying;
  const quizMode: QuizMode = state.mode === 'sync' ? 'sync' : 'classic';

  return {
    id: row.id,
    mode: quizMode,
    title: state.title,
    status: row.status as QuizStatus,
    role,
    authorName: usersMap.get(row.player1Id)?.name ?? null,
    guesserName: row.player2Id ? (usersMap.get(row.player2Id)?.name ?? null) : null,
    questions: state.questions.map((q, idx) => ({
      prompt: q.prompt,
      options: q.options,
      correctIndex: revealAnswers ? q.correctIndex : null,
      partnerAnswerIndex: state.answers ? (state.answers[idx] ?? null) : null,
    })),
    canSubmit: isPlaying && role === 'guesser',
    correctCount: state.correctCount,
    totalCount: state.questions.length,
    percent: state.percent,
    verdict: state.percent !== null ? getQuizVerdict(state.percent, quizMode) : null,
    winnerId: resolveWinnerUserId(row),
    wager: state.wager ?? null,
    wagerCouponId: state.wagerCouponId ?? null,
    lastReaction: toGameReactionDto(state.lastReaction, myRole, row, usersMap),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    finishedAt: row.finishedAt,
  };
}

export function registerQuizRoutes(app: FastifyInstance, deps: GameRouteDeps): void {
  const { db, env, hub, push } = deps;
  const now = deps.now ?? (() => Date.now());
  const requireAuth = createRequireAuth(db, env, now);

  app.get(`${routePrefix}/matches`, { preHandler: [requireAuth] }, async (request) => {
    const userId = request.currentUser.id;
    const usersMap = loadPublicUsersMap(db);
    const rows = loadUserGameMatches(db, SLUG, userId);

    const activeMatches: QuizMatchDto[] = [];
    const recentMatches: QuizMatchDto[] = [];
    let completed = 0;
    let percentSum = 0;

    for (const row of rows) {
      const dto = toQuizDto(row, userId, usersMap);
      if (row.status === 'playing') {
        activeMatches.push(dto);
      } else {
        if (recentMatches.length < 12) {
          recentMatches.push(dto);
        }
        if (row.status === 'finished' && dto.percent !== null) {
          completed += 1;
          percentSum += dto.percent;
        }
      }
    }

    const response: QuizListResponse = {
      activeMatches,
      recentMatches,
      pendingCount: activeMatches.filter((m) => m.canSubmit).length,
      stats: {
        completed,
        avgPercent: completed > 0 ? Math.round(percentSum / completed) : 0,
      },
    };
    return response;
  });

  app.get(`${routePrefix}/matches/:id`, { preHandler: [requireAuth] }, async (request) => {
    const { id } = gameIdParamSchema.parse(request.params);
    const { row } = loadParticipantGameMatch(db, SLUG, id, request.currentUser.id);
    return { match: toQuizDto(row, request.currentUser.id, loadPublicUsersMap(db)) };
  });

  app.post(`${routePrefix}/matches`, { preHandler: [requireAuth] }, async (request, reply) => {
    const input = createQuizMatchSchema.parse(request.body);
    const userId = request.currentUser.id;
    const partnerId = requireGamePartnerId(db, userId);
    const usersMap = loadPublicUsersMap(db);
    const authorName = usersMap.get(userId)?.name ?? 'Партнёр';
    const ts = now();

    const quizMode: QuizMode = input.mode ?? 'classic';
    const cleanWager = quizMode === 'classic' && input.wager?.trim() ? input.wager.trim() : null;

    const state: QuizInternalState = {
      mode: quizMode,
      title:
        input.title?.trim() ||
        (quizMode === 'sync' ? `Блиц на совпадение от ${authorName}` : `Вопросы от ${authorName}`),
      questions: input.questions.map((q) => ({
        prompt: q.prompt,
        options: q.options,
        correctIndex: q.correctIndex,
      })),
      answers: null,
      correctCount: null,
      percent: null,
      wager: cleanWager,
      wagerCouponId: null,
      lastReaction: null,
    };

    const id = generateId('gm');
    const created: GameMatchRow = {
      id,
      gameId: SLUG,
      mode: 'pvp',
      status: 'playing',
      player1Id: userId,
      player2Id: partnerId,
      turnPlayer: 'p2',
      winnerRole: null,
      stateJson: JSON.stringify(state),
      createdAt: ts,
      updatedAt: ts,
      finishedAt: null,
    };
    db.insert(gameMatches).values(created).run();

    broadcastGameSync(hub, { actorId: userId, mode: 'pvp' });
    notifyGamePartner(push, {
      actorId: userId,
      slug: SLUG,
      matchId: id,
      body: `${authorName} создал(а) викторину: ${truncatePushText(state.title, 65)}`,
    });

    return reply.code(201).send({ match: toQuizDto(created, userId, usersMap) });
  });

  app.post(`${routePrefix}/matches/:id/submit`, { preHandler: [requireAuth] }, async (request) => {
    const { id } = gameIdParamSchema.parse(request.params);
    const input = submitQuizAnswersSchema.parse(request.body);
    const userId = request.currentUser.id;
    const ts = now();

    const updated = db.transaction((tx) => {
      const { row } = loadParticipantGameMatch(tx, SLUG, id, userId);
      if (row.status !== 'playing') {
        throw new HttpError(409, 'Эта викторина уже завершена');
      }
      if (row.player2Id !== userId) {
        throw new HttpError(403, 'Эту викторину проходит ваш партнёр');
      }

      const state = parseState(row);
      if (input.answers.length !== state.questions.length) {
        throw new HttpError(400, 'Ответьте на все вопросы викторины');
      }
      for (let i = 0; i < state.questions.length; i += 1) {
        const ans = input.answers[i]!;
        if (ans < 0 || ans >= state.questions[i]!.options.length) {
          throw new HttpError(400, 'Некорректный вариант ответа');
        }
      }

      const scored = scoreQuizAttempt(
        state.questions.map((q) => q.correctIndex),
        input.answers,
      );
      state.answers = input.answers;
      state.correctCount = scored.correctCount;
      state.percent = scored.percent;

      const quizMode: QuizMode = state.mode === 'sync' ? 'sync' : 'classic';
      const winnerRole: GamePlayerRole | null =
        quizMode === 'sync' ? null : scored.guesserWon ? 'p2' : 'p1';

      const nextJson = JSON.stringify(state);
      tx.update(gameMatches)
        .set({
          status: 'finished',
          winnerRole,
          stateJson: nextJson,
          updatedAt: ts,
          finishedAt: ts,
        })
        .where(eq(gameMatches.id, id))
        .run();

      return {
        ...row,
        status: 'finished',
        winnerRole,
        stateJson: nextJson,
        updatedAt: ts,
        finishedAt: ts,
      };
    });

    broadcastGameSync(hub, { actorId: userId, mode: 'pvp', finished: true });

    const finalState = parseState(updated);
    notifyGamePartner(push, {
      actorId: userId,
      slug: SLUG,
      matchId: updated.id,
      body: `${request.currentUser.name} прошёл(а) викторину: ${finalState.correctCount ?? 0} из ${finalState.questions.length}`,
    });

    return { match: toQuizDto(updated, userId, loadPublicUsersMap(db)) };
  });

  app.post(`${routePrefix}/matches/:id/abandon`, { preHandler: [requireAuth] }, async (request) => {
    const { id } = gameIdParamSchema.parse(request.params);
    const userId = request.currentUser.id;
    const { row } = loadParticipantGameMatch(db, SLUG, id, userId);

    if (row.status === 'finished' || row.status === 'abandoned') {
      return { match: toQuizDto(row, userId, loadPublicUsersMap(db)) };
    }

    const ts = now();
    db.update(gameMatches)
      .set({ status: 'abandoned', updatedAt: ts, finishedAt: ts })
      .where(eq(gameMatches.id, id))
      .run();

    broadcastGameSync(hub, { actorId: userId, mode: 'pvp' });

    const updated: GameMatchRow = { ...row, status: 'abandoned', updatedAt: ts, finishedAt: ts };
    return { match: toQuizDto(updated, userId, loadPublicUsersMap(db)) };
  });

  app.post(
    `${routePrefix}/matches/:id/reaction`,
    { preHandler: [requireAuth] },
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
        parseState,
        setReaction: (state, role, msg, ts) => {
          state.lastReaction = { by: role, text: msg, at: ts };
        },
      });
      return { match: toQuizDto(updated, request.currentUser.id, loadPublicUsersMap(db)) };
    },
  );

  app.post(
    `${routePrefix}/matches/:id/claim-wager`,
    { preHandler: [requireAuth] },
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
        match: toQuizDto(updatedRow, request.currentUser.id, loadPublicUsersMap(db)),
        couponId,
      });
    },
  );
}
