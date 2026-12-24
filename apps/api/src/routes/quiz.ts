import {
  createQuizCustomQuestionSchema,
  createQuizMatchSchema,
  gameReactionInputSchema,
  getQuizVerdict,
  normalizeQuizPrompt,
  QUIZ_CUSTOM_MAX_COUNT,
  rematchQuizMatchSchema,
  scoreQuizAttempt,
  submitQuizAnswersSchema,
  type QuizCustomQuestionDto,
  type QuizCustomQuestionsResponse,
  type QuizListResponse,
  type QuizMatchDto,
  type QuizMode,
  type QuizStatus,
} from '@budget/shared';
import { and, desc, eq } from 'drizzle-orm';
import { type FastifyInstance } from 'fastify';
import {
  gameMatches,
  quizCustomQuestions,
  type GameMatchRow,
  type QuizCustomQuestionRow,
} from '../db/schema.js';
import { generateId } from '../lib/crypto.js';
import { HttpError } from '../lib/errors.js';
import {
  assertGameParticipant,
  broadcastGameSync,
  createReactionPushCooldown,
  executeClaimGameWager,
  executeGameReaction,
  GAME_META,
  gameIdParamSchema,
  getGameRole,
  loadParticipantGameMatch,
  loadPublicUsersMap,
  loadUserGameMatches,
  notifyGamePartner,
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
import { compareMatchesByFinishedDesc } from '../services/games/lobby-stats.js';
import { createRequireAuth } from '../plugins/auth.js';
import { truncatePushText } from '../push/service.js';

const SLUG = 'quiz' as const;
const { routePrefix } = GAME_META[SLUG];
const REACTION_PUSH_COOLDOWN_MS = 15_000;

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
  rematchMatchId?: string | null;
  lastReaction?: InternalGameReaction | null;
}

function parseState(row: GameMatchRow): QuizInternalState {
  return parseGameStateJson<QuizInternalState>(row.stateJson, SLUG);
}

function toCustomQuestionDto(
  row: QuizCustomQuestionRow,
  usersMap: PublicUsersMap,
): QuizCustomQuestionDto {
  const parsedOptions = JSON.parse(row.optionsJson) as unknown;
  if (!Array.isArray(parsedOptions) || parsedOptions.some((option) => typeof option !== 'string')) {
    throw new Error(`Invalid options JSON for custom quiz question ${row.id}`);
  }
  const options = parsedOptions as string[];
  return {
    id: row.id,
    authorId: row.authorId,
    authorName: usersMap.get(row.authorId)?.name ?? null,
    category: row.category,
    prompt: row.prompt,
    options,
    createdAt: row.createdAt,
  };
}

function toQuizDto(
  row: GameMatchRow,
  viewerId: string,
  usersMap: PublicUsersMap,
  parsedState?: QuizInternalState,
): QuizMatchDto {
  const state = parsedState ?? parseState(row);
  const myRole: GamePlayerRole = assertGameParticipant(SLUG, row, viewerId);
  const role: 'author' | 'guesser' = myRole === 'p1' ? 'author' : 'guesser';
  const isPlaying = row.status === 'playing';
  const revealAnswers = role === 'author' || (row.status === 'finished' && state.percent !== null);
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
    rematchMatchId: state.rematchMatchId ?? null,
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
  const { limitMutation, limitCreate, limitReaction } = resolveGameRateLimitHooks({
    rateLimiters: deps.rateLimiters,
    now,
  });
  const canSendReactionPush = createReactionPushCooldown(REACTION_PUSH_COOLDOWN_MS);

  app.get(`${routePrefix}/matches`, { preHandler: [requireAuth] }, async (request) => {
    const userId = request.currentUser.id;
    const usersMap = loadPublicUsersMap(db);
    const rows = loadUserGameMatches(db, SLUG, userId);

    const activeMatches: QuizMatchDto[] = [];
    const finishedEntries: Array<{ row: GameMatchRow; state: QuizInternalState }> = [];
    const usedPromptSet = new Set<string>();
    let nonAbandonedSeen = 0;
    let completed = 0;
    let percentSum = 0;
    let syncCompleted = 0;
    let syncPercentSum = 0;

    for (const row of rows) {
      if (row.status === 'abandoned') continue;
      const state = parseState(row);
      if (nonAbandonedSeen < 30) {
        for (const q of state.questions) {
          const norm = normalizeQuizPrompt(q.prompt);
          if (norm) usedPromptSet.add(norm);
        }
        nonAbandonedSeen += 1;
      }
      if (row.status === 'playing') {
        activeMatches.push(toQuizDto(row, userId, usersMap, state));
      } else if (row.status === 'finished') {
        finishedEntries.push({ row, state });
        if (state.percent !== null) {
          if (state.mode === 'sync') {
            syncCompleted += 1;
            syncPercentSum += state.percent;
          } else {
            completed += 1;
            percentSum += state.percent;
          }
        }
      }
    }

    finishedEntries.sort((a, b) => compareMatchesByFinishedDesc(a.row, b.row));
    const recentMatches = finishedEntries
      .slice(0, 12)
      .map((entry) => toQuizDto(entry.row, userId, usersMap, entry.state));

    const response: QuizListResponse = {
      activeMatches,
      recentMatches,
      pendingCount: activeMatches.filter((m) => m.canSubmit).length,
      usedPrompts: Array.from(usedPromptSet),
      stats: {
        completed,
        avgPercent: completed > 0 ? Math.round(percentSum / completed) : 0,
        syncCompleted,
        syncAvgPercent: syncCompleted > 0 ? Math.round(syncPercentSum / syncCompleted) : 0,
      },
    };
    return response;
  });

  app.get(`${routePrefix}/matches/:id`, { preHandler: [requireAuth] }, async (request) => {
    const { id } = gameIdParamSchema.parse(request.params);
    const { row } = loadParticipantGameMatch(db, SLUG, id, request.currentUser.id);
    return { match: toQuizDto(row, request.currentUser.id, loadPublicUsersMap(db)) };
  });

  app.post(
    `${routePrefix}/matches`,
    { preHandler: [requireAuth, limitCreate] },
    async (request, reply) => {
      const input = createQuizMatchSchema.parse(request.body);
      const userId = request.currentUser.id;
      const usersMap = loadPublicUsersMap(db);
      const authorName = usersMap.get(userId)?.name ?? 'Партнёр';
      const ts = now();

      const quizMode: QuizMode = input.mode ?? 'classic';
      const cleanWager = quizMode === 'classic' && input.wager?.trim() ? input.wager.trim() : null;

      const state: QuizInternalState = {
        mode: quizMode,
        title:
          input.title?.trim() ||
          (quizMode === 'sync'
            ? `Блиц на совпадение от ${authorName}`
            : `Вопросы от ${authorName}`),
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
      const created = db.transaction((tx) => {
        const partnerId = requireGamePartnerId(tx, userId);
        const row: GameMatchRow = {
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
        tx.insert(gameMatches).values(row).run();
        return row;
      });

      broadcastGameSync(hub, { actorId: userId, mode: 'pvp' });
      const titleLabel = truncatePushText(state.title, 65);
      notifyGamePartner(push, {
        actorId: userId,
        slug: SLUG,
        matchId: id,
        body: cleanWager
          ? `${authorName} создал(а) викторину «${titleLabel}» на желание: «${truncatePushText(cleanWager, 60)}»`
          : `${authorName} создал(а) викторину: ${titleLabel}`,
      });

      return reply.code(201).send({ match: toQuizDto(created, userId, usersMap) });
    },
  );

  app.post(
    `${routePrefix}/matches/:id/submit`,
    { preHandler: [requireAuth, limitMutation] },
    async (request) => {
      const { id } = gameIdParamSchema.parse(request.params);
      const input = submitQuizAnswersSchema.parse(request.body);
      const userId = request.currentUser.id;
      const ts = now();

      const { updated, finalState } = db.transaction((tx) => {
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
          updated: {
            ...row,
            status: 'finished' as const,
            winnerRole,
            stateJson: nextJson,
            updatedAt: ts,
            finishedAt: ts,
          },
          finalState: state,
        };
      });

      broadcastGameSync(hub, { actorId: userId, mode: 'pvp', finished: true });

      const isSyncMode = finalState.mode === 'sync';
      notifyGamePartner(push, {
        actorId: userId,
        slug: SLUG,
        matchId: updated.id,
        body: isSyncMode
          ? `${request.currentUser.name} ответил(а) на блиц — посмотри совпадения`
          : `${request.currentUser.name} прошёл(а) викторину — посмотри результат`,
        tagSuffix: 'finish',
      });

      return {
        match: toQuizDto(updated, userId, loadPublicUsersMap(db), finalState),
      };
    },
  );

  app.post(
    `${routePrefix}/matches/:id/abandon`,
    { preHandler: [requireAuth, limitMutation] },
    async (request) => {
      const { id } = gameIdParamSchema.parse(request.params);
      const userId = request.currentUser.id;
      const ts = now();

      const { updated, changed, forfeitedWager } = db.transaction((tx) => {
        const { row, role } = loadParticipantGameMatch(tx, SLUG, id, userId);
        if (row.status === 'finished' || row.status === 'abandoned') {
          return { updated: row, changed: false, forfeitedWager: false };
        }

        const state = parseState(row);
        const forfeitedWager =
          state.mode !== 'sync' && typeof state.wager === 'string' && state.wager.trim().length > 0;
        const status = forfeitedWager ? 'finished' : 'abandoned';
        const winnerRole = forfeitedWager ? (role === 'p1' ? 'p2' : 'p1') : row.winnerRole;
        tx.update(gameMatches)
          .set({ status, winnerRole, updatedAt: ts, finishedAt: ts })
          .where(eq(gameMatches.id, id))
          .run();

        const nextRow: GameMatchRow = {
          ...row,
          status,
          winnerRole,
          updatedAt: ts,
          finishedAt: ts,
        };
        return { updated: nextRow, changed: true, forfeitedWager };
      });

      if (changed) {
        broadcastGameSync(hub, { actorId: userId, mode: 'pvp', finished: forfeitedWager });
        notifyGamePartner(push, {
          actorId: userId,
          slug: SLUG,
          matchId: updated.id,
          body: forfeitedWager
            ? `${request.currentUser.name} сдал(а) раунд викторины — партия завершена`
            : `${request.currentUser.name} отменил(а) раунд викторины`,
          tagSuffix: 'finish',
        });
      }

      return { match: toQuizDto(updated, userId, loadPublicUsersMap(db)) };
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
      return { match: toQuizDto(updated, request.currentUser.id, loadPublicUsersMap(db)) };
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
        match: toQuizDto(updatedRow, request.currentUser.id, loadPublicUsersMap(db)),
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
      const usersMap = loadPublicUsersMap(db);
      const authorName = usersMap.get(userId)?.name ?? 'Партнёр';
      const ts = now();

      const result = db.transaction((tx) => {
        const { row } = loadParticipantGameMatch(tx, SLUG, id, userId);
        if (row.status === 'playing') {
          throw new HttpError(409, 'Сначала завершите текущую викторину');
        }
        const prevState = parseState(row);
        if (prevState.rematchMatchId) {
          const existing = tx
            .select()
            .from(gameMatches)
            .where(and(eq(gameMatches.id, prevState.rematchMatchId), eq(gameMatches.gameId, SLUG)))
            .get();
          if (existing && existing.status !== 'abandoned' && getGameRole(existing, userId)) {
            return {
              matchRow: existing,
              matchState: parseState(existing),
              created: false as const,
            };
          }
        }

        const input = rematchQuizMatchSchema.parse(request.body);
        const partnerId = row.player1Id === userId ? row.player2Id : row.player1Id;
        const resolvedPartnerId = partnerId ?? requireGamePartnerId(tx, userId);
        const quizMode: QuizMode = input.mode ?? (prevState.mode === 'sync' ? 'sync' : 'classic');

        // Wager is uniformly reset to null on rematch across all games
        const nextState: QuizInternalState = {
          mode: quizMode,
          title:
            input.title?.trim() ||
            (quizMode === 'sync'
              ? `Реванш: Блиц от ${authorName}`
              : `Реванш: Вопросы от ${authorName}`),
          questions: input.questions.map((q) => ({
            prompt: q.prompt,
            options: q.options,
            correctIndex: q.correctIndex,
          })),
          answers: null,
          correctCount: null,
          percent: null,
          wager: null,
          wagerCouponId: null,
          rematchMatchId: null,
          lastReaction: null,
        };

        const newId = generateId('gm');
        const createdRow: GameMatchRow = {
          id: newId,
          gameId: SLUG,
          mode: 'pvp',
          status: 'playing',
          player1Id: userId,
          player2Id: resolvedPartnerId,
          turnPlayer: 'p2',
          winnerRole: null,
          stateJson: JSON.stringify(nextState),
          createdAt: ts,
          updatedAt: ts,
          finishedAt: null,
        };
        tx.insert(gameMatches).values(createdRow).run();

        prevState.rematchMatchId = newId;
        tx.update(gameMatches)
          .set({ stateJson: JSON.stringify(prevState) })
          .where(eq(gameMatches.id, row.id))
          .run();

        return { matchRow: createdRow, matchState: nextState, created: true as const };
      });

      if (result.created) {
        broadcastGameSync(hub, { actorId: userId, mode: 'pvp' });
        notifyGamePartner(push, {
          actorId: userId,
          slug: SLUG,
          matchId: result.matchRow.id,
          body: `${authorName} зовёт на реванш в викторине: ${truncatePushText(result.matchState.title, 55)}`,
        });
      }

      return reply
        .code(result.created ? 201 : 200)
        .send({ match: toQuizDto(result.matchRow, userId, usersMap, result.matchState) });
    },
  );

  app.get(`${routePrefix}/custom-questions`, { preHandler: [requireAuth] }, async () => {
    const usersMap = loadPublicUsersMap(db);
    const rows = db
      .select()
      .from(quizCustomQuestions)
      .orderBy(desc(quizCustomQuestions.createdAt))
      .all();
    const response: QuizCustomQuestionsResponse = {
      items: rows.map((r) => toCustomQuestionDto(r, usersMap)),
    };
    return response;
  });

  app.post(
    `${routePrefix}/custom-questions`,
    { preHandler: [requireAuth, limitCreate] },
    async (request, reply) => {
      const input = createQuizCustomQuestionSchema.parse(request.body);
      const userId = request.currentUser.id;
      const ts = now();

      const row = db.transaction((tx) => {
        const existingRows = tx
          .select({ prompt: quizCustomQuestions.prompt })
          .from(quizCustomQuestions)
          .all();
        if (existingRows.length >= QUIZ_CUSTOM_MAX_COUNT) {
          throw new HttpError(409, `В банке уже максимум ${QUIZ_CUSTOM_MAX_COUNT} вопросов`);
        }

        const normNew = normalizeQuizPrompt(input.prompt);
        if (existingRows.some((r) => normalizeQuizPrompt(r.prompt) === normNew)) {
          throw new HttpError(409, 'Такой вопрос уже сохранён в банке');
        }

        const inserted: QuizCustomQuestionRow = {
          id: generateId('qcq'),
          authorId: userId,
          category: input.category,
          prompt: input.prompt,
          optionsJson: JSON.stringify(input.options),
          createdAt: ts,
        };
        tx.insert(quizCustomQuestions).values(inserted).run();
        return inserted;
      });

      broadcastGameSync(hub, { actorId: userId, mode: 'pvp' });
      const usersMap = loadPublicUsersMap(db);
      return reply.code(201).send({ item: toCustomQuestionDto(row, usersMap) });
    },
  );

  app.delete(
    `${routePrefix}/custom-questions/:id`,
    { preHandler: [requireAuth, limitMutation] },
    async (request) => {
      const { id } = gameIdParamSchema.parse(request.params);
      const userId = request.currentUser.id;
      db.transaction((tx) => {
        const row = tx
          .select()
          .from(quizCustomQuestions)
          .where(eq(quizCustomQuestions.id, id))
          .get();
        if (!row) {
          throw new HttpError(404, 'Вопрос не найден');
        }
        if (row.authorId !== userId) {
          throw new HttpError(403, 'Удалить можно только свой вопрос');
        }
        tx.delete(quizCustomQuestions).where(eq(quizCustomQuestions.id, id)).run();
      });
      broadcastGameSync(hub, { actorId: userId, mode: 'pvp' });
      return { ok: true };
    },
  );
}
