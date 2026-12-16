import {
  createQuizMatchSchema,
  getQuizVerdict,
  scoreQuizAttempt,
  submitQuizAnswersSchema,
  type QuizListResponse,
  type QuizMatchDto,
  type QuizStatus,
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
import { truncatePushText, type PushService } from '../push/service.js';
import { type RealtimeHub } from '../realtime/hub.js';

const GAME_ID = 'quiz';
const idParamSchema = z.object({ id: z.string().min(1) });

interface QuizInternalQuestion {
  prompt: string;
  options: string[];
  correctIndex: number;
}

interface QuizInternalState {
  title: string;
  questions: QuizInternalQuestion[];
  answers: number[] | null;
  correctCount: number | null;
  percent: number | null;
}

function parseState(raw: string): QuizInternalState {
  return JSON.parse(raw) as QuizInternalState;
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

function toQuizDto(
  row: GameMatchRow,
  viewerId: string,
  usersMap: Map<string, UserRow>,
): QuizMatchDto {
  const state = parseState(row.stateJson);
  const role: 'author' | 'guesser' = row.player1Id === viewerId ? 'author' : 'guesser';
  const isPlaying = row.status === 'playing';
  const revealAnswers = role === 'author' || !isPlaying;

  return {
    id: row.id,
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
    verdict: state.percent !== null ? getQuizVerdict(state.percent) : null,
    winnerId: resolveWinnerUserId(row),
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
    throw new HttpError(404, 'Раунд викторины не найден');
  }
  if (row.player1Id !== userId && row.player2Id !== userId) {
    throw new HttpError(403, 'Нет доступа к этой викторине');
  }
  return row;
}

export function registerQuizRoutes(
  app: FastifyInstance,
  deps: { db: AppDb; env: AppEnv; hub?: RealtimeHub; push?: PushService; now?: () => number },
): void {
  const { db, env, hub, push } = deps;
  const now = deps.now ?? (() => Date.now());
  const requireAuth = createRequireAuth(db, env, now);

  app.get('/api/games/quiz/matches', { preHandler: [requireAuth] }, async (request) => {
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

    const pendingCount = activeMatches.filter((m) => m.canSubmit).length;

    const response: QuizListResponse = {
      activeMatches,
      recentMatches,
      pendingCount,
      stats: {
        completed,
        avgPercent: completed > 0 ? Math.round(percentSum / completed) : 0,
      },
    };
    return response;
  });

  app.get('/api/games/quiz/matches/:id', { preHandler: [requireAuth] }, async (request) => {
    const { id } = idParamSchema.parse(request.params);
    const row = getParticipantMatch(db, id, request.currentUser.id);
    const usersMap = loadUsersMap(db);
    return { match: toQuizDto(row, request.currentUser.id, usersMap) };
  });

  app.post('/api/games/quiz/matches', { preHandler: [requireAuth] }, async (request, reply) => {
    const input = createQuizMatchSchema.parse(request.body);
    const userId = request.currentUser.id;
    const partner = db.select().from(users).where(ne(users.id, userId)).get();
    if (!partner) {
      throw new HttpError(400, 'Партнёр ещё не создан в приложении');
    }

    const usersMap = loadUsersMap(db);
    const authorName = usersMap.get(userId)?.name ?? 'Партнёр';
    const ts = now();

    const state: QuizInternalState = {
      title: input.title?.trim() || `Вопросы от ${authorName}`,
      questions: input.questions.map((q) => ({
        prompt: q.prompt,
        options: q.options,
        correctIndex: q.correctIndex,
      })),
      answers: null,
      correctCount: null,
      percent: null,
    };

    const id = generateId('gm');
    db.insert(gameMatches)
      .values({
        id,
        gameId: GAME_ID,
        mode: 'pvp',
        status: 'playing',
        player1Id: userId,
        player2Id: partner.id,
        turnPlayer: 'p2',
        winnerRole: null,
        stateJson: JSON.stringify(state),
        createdAt: ts,
        updatedAt: ts,
        finishedAt: null,
      })
      .run();

    hub?.broadcastSync({ entities: ['games'], actorId: userId });

    push?.notifyPartner({
      actorId: userId,
      category: 'games',
      title: 'Викторина',
      body: `${authorName} создал(а) викторину: ${truncatePushText(state.title, 65)}`,
      url: '/games',
      tag: `game:quiz:${id}`,
    });

    const created = db.select().from(gameMatches).where(eq(gameMatches.id, id)).get()!;
    return reply.code(201).send({ match: toQuizDto(created, userId, usersMap) });
  });

  app.post('/api/games/quiz/matches/:id/submit', { preHandler: [requireAuth] }, async (request) => {
    const { id } = idParamSchema.parse(request.params);
    const input = submitQuizAnswersSchema.parse(request.body);
    const userId = request.currentUser.id;
    const ts = now();

    const updated = db.transaction((tx) => {
      const row = tx
        .select()
        .from(gameMatches)
        .where(and(eq(gameMatches.id, id), eq(gameMatches.gameId, GAME_ID)))
        .get();
      if (!row) {
        throw new HttpError(404, 'Раунд викторины не найден');
      }
      if (row.player1Id !== userId && row.player2Id !== userId) {
        throw new HttpError(403, 'Нет доступа к этой викторине');
      }
      if (row.status !== 'playing') {
        throw new HttpError(409, 'Эта викторина уже завершена');
      }
      if (row.player2Id !== userId) {
        throw new HttpError(403, 'Эту викторину проходит ваш партнёр');
      }

      const state = parseState(row.stateJson);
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

      const winnerRole: 'p1' | 'p2' = scored.guesserWon ? 'p2' : 'p1';

      tx.update(gameMatches)
        .set({
          status: 'finished',
          winnerRole,
          stateJson: JSON.stringify(state),
          updatedAt: ts,
          finishedAt: ts,
        })
        .where(eq(gameMatches.id, id))
        .run();

      const nextRow = tx.select().from(gameMatches).where(eq(gameMatches.id, id)).get();
      if (!nextRow) throw new HttpError(500, 'Не удалось сохранить ответы');
      return nextRow;
    });

    hub?.broadcastSync({ entities: ['games', 'analytics'], actorId: userId });

    const finalState = parseState(updated.stateJson);
    push?.notifyPartner({
      actorId: userId,
      category: 'games',
      title: 'Викторина',
      body: `${request.currentUser.name} прошёл(а) викторину: ${finalState.correctCount ?? 0} из ${finalState.questions.length}`,
      url: '/games',
      tag: `game:quiz:${updated.id}`,
    });

    const usersMap = loadUsersMap(db);
    return { match: toQuizDto(updated, userId, usersMap) };
  });

  app.post(
    '/api/games/quiz/matches/:id/abandon',
    { preHandler: [requireAuth] },
    async (request) => {
      const { id } = idParamSchema.parse(request.params);
      const userId = request.currentUser.id;
      const row = getParticipantMatch(db, id, userId);

      if (row.status === 'finished' || row.status === 'abandoned') {
        const usersMap = loadUsersMap(db);
        return { match: toQuizDto(row, userId, usersMap) };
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

      hub?.broadcastSync({ entities: ['games'], actorId: userId });

      const updated = db.select().from(gameMatches).where(eq(gameMatches.id, id)).get()!;
      const usersMap = loadUsersMap(db);
      return { match: toQuizDto(updated, userId, usersMap) };
    },
  );
}
