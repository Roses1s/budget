import {
  WORDLE_MAX_ATTEMPTS,
  WORDLE_WORD_LENGTH,
  createWordleMatchSchema,
  evaluateWordleGuess,
  gameReactionInputSchema,
  normalizeRuWord,
  pickDailyWord,
  pickRandomWord,
  submitWordleGuessSchema,
  type WordleAttemptDto,
  type WordleDailyDuelDto,
  type WordleDailyDuelSideDto,
  type WordleListResponse,
  type WordleMatchDto,
  type WordleMode,
  type WordleRevealedHintDto,
  type WordleStatus,
} from '@budget/shared';
import { and, desc, eq, ne } from 'drizzle-orm';
import { type FastifyInstance } from 'fastify';
import { z } from 'zod';
import { type AppDb } from '../db/index.js';
import { coupons, gameMatches, users, type GameMatchRow, type UserRow } from '../db/schema.js';
import { type AppEnv } from '../env.js';
import { generateId } from '../lib/crypto.js';
import { currentMoscowDate } from '../lib/date.js';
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

const GAME_ID = 'wordle';
const idParamSchema = z.object({ id: z.string().min(1) });

interface WordleInternalState {
  variant: WordleMode;
  secretWord: string;
  hint: string | null;
  dailyDate: string | null;
  attempts: WordleAttemptDto[];
  wonByGuesser: boolean | null;
  revealedHint?: WordleRevealedHintDto | null;
  wager?: string | null;
  wagerCouponId?: string | null;
  lastReaction?: InternalGameReaction | null;
}

function prevIsoDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d!));
  dt.setUTCDate(dt.getUTCDate() - 1);
  return dt.toISOString().slice(0, 10);
}

function computeDailyStreaks(
  wonDates: Set<string>,
  todayDate: string,
): {
  current: number;
  best: number;
} {
  if (wonDates.size === 0) return { current: 0, best: 0 };
  const sorted = [...wonDates].sort();
  let best = 0;
  let run = 0;
  let prev: string | null = null;
  for (const d of sorted) {
    if (prev && prevIsoDate(d) === prev) {
      run += 1;
    } else {
      run = 1;
    }
    if (run > best) best = run;
    prev = d;
  }

  let current = 0;
  let cursor = wonDates.has(todayDate) ? todayDate : prevIsoDate(todayDate);
  while (wonDates.has(cursor)) {
    current += 1;
    cursor = prevIsoDate(cursor);
  }
  return { current, best };
}

function parseState(raw: string): WordleInternalState {
  return parseGameStateJson<WordleInternalState>(raw, 'wordle');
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

function toWordleDto(
  row: GameMatchRow,
  viewerId: string,
  usersMap: Map<string, UserRow>,
): WordleMatchDto {
  const state = parseState(row.stateJson);
  const isPvp = state.variant === 'pvp';
  // In PvP: p1 is the setter, p2 is the guesser.
  // In bot/daily: p1 is the guesser (bot is p2).
  const role: 'setter' | 'guesser' = isPvp && row.player1Id === viewerId ? 'setter' : 'guesser';
  const setterName = isPvp ? (usersMap.get(row.player1Id)?.name ?? null) : 'Словарь';
  const guesserId = isPvp ? row.player2Id : row.player1Id;
  const guesserName = guesserId ? (usersMap.get(guesserId)?.name ?? null) : null;

  const isPlaying = row.status === 'playing';
  const revealSecret = role === 'setter' || !isPlaying;
  const myRole: 'p1' | 'p2' = row.player1Id === viewerId ? 'p1' : 'p2';

  return {
    id: row.id,
    mode: state.variant,
    status: row.status as WordleStatus,
    role,
    setterName,
    guesserName,
    hint: state.hint,
    dailyDate: state.dailyDate,
    attempts: state.attempts,
    maxAttempts: WORDLE_MAX_ATTEMPTS,
    secretWord: revealSecret ? state.secretWord : null,
    canGuess: isPlaying && role === 'guesser' && state.attempts.length < WORDLE_MAX_ATTEMPTS,
    wonByGuesser: state.wonByGuesser,
    winnerId: resolveWinnerUserId(row),
    revealedHint: state.revealedHint ?? null,
    canRevealHint:
      isPlaying &&
      state.variant !== 'pvp' &&
      role === 'guesser' &&
      !state.revealedHint &&
      state.attempts.length < WORDLE_MAX_ATTEMPTS,
    wager: state.wager ?? null,
    wagerCouponId: state.wagerCouponId ?? null,
    lastReaction: toGameReactionDto(state.lastReaction, myRole, row, usersMap),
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

export function registerWordleRoutes(
  app: FastifyInstance,
  deps: { db: AppDb; env: AppEnv; hub?: RealtimeHub; push?: PushService; now?: () => number },
): void {
  const { db, env, hub, push } = deps;
  const now = deps.now ?? (() => Date.now());
  const requireAuth = createRequireAuth(db, env, now);

  app.get('/api/games/wordle/matches', { preHandler: [requireAuth] }, async (request) => {
    const userId = request.currentUser.id;
    const usersMap = loadUsersMap(db);
    const todayDate = currentMoscowDate(now());

    let partnerUser: UserRow | null = null;
    for (const u of usersMap.values()) {
      if (u.id !== userId) partnerUser = u;
    }

    const allWordleRows = db
      .select()
      .from(gameMatches)
      .where(eq(gameMatches.gameId, GAME_ID))
      .orderBy(desc(gameMatches.updatedAt))
      .all();

    const activeMatches: WordleMatchDto[] = [];
    const recentMatches: WordleMatchDto[] = [];
    let played = 0;
    let guessed = 0;
    let pvpWins = 0;
    const distribution: [number, number, number, number, number, number] = [0, 0, 0, 0, 0, 0];
    const dailyWonDates = new Set<string>();

    let myTodayDaily: { row: GameMatchRow; state: WordleInternalState } | null = null;
    let partnerTodayDaily: { row: GameMatchRow; state: WordleInternalState } | null = null;

    for (const row of allWordleRows) {
      const state = parseState(row.stateJson);

      // Track today's daily duel for both partners (non-abandoned)
      if (
        state.variant === 'daily' &&
        state.dailyDate === todayDate &&
        row.status !== 'abandoned'
      ) {
        if (row.player1Id === userId && !myTodayDaily) {
          myTodayDaily = { row, state };
        } else if (partnerUser && row.player1Id === partnerUser.id && !partnerTodayDaily) {
          partnerTodayDaily = { row, state };
        }
      }

      if (row.player1Id !== userId && row.player2Id !== userId) continue;

      const dto = toWordleDto(row, userId, usersMap);
      if (row.status === 'playing') {
        activeMatches.push(dto);
      } else {
        if (recentMatches.length < 12) {
          recentMatches.push(dto);
        }
        if (row.status === 'finished') {
          played += 1;
          if (dto.role === 'guesser' && dto.wonByGuesser) {
            guessed += 1;
            const idx = Math.min(WORDLE_MAX_ATTEMPTS, Math.max(1, dto.attempts.length)) - 1;
            distribution[idx] = (distribution[idx] ?? 0) + 1;
            if (state.variant === 'daily' && state.dailyDate) {
              dailyWonDates.add(state.dailyDate);
            }
          }
          if (dto.mode === 'pvp' && dto.winnerId === userId) {
            pvpWins += 1;
          }
        }
      }
    }

    const buildDuelSide = (
      name: string,
      entry: { row: GameMatchRow; state: WordleInternalState } | null,
      allowGrid: boolean,
    ): WordleDailyDuelSideDto => {
      if (!entry) {
        return {
          name,
          status: 'not_started',
          attemptsUsed: 0,
          maxAttempts: WORDLE_MAX_ATTEMPTS,
          usedHint: false,
          grid: null,
        };
      }
      const status: WordleDailyDuelSideDto['status'] =
        entry.row.status === 'playing' ? 'playing' : entry.state.wonByGuesser ? 'won' : 'lost';
      return {
        name,
        status,
        attemptsUsed: entry.state.attempts.length,
        maxAttempts: WORDLE_MAX_ATTEMPTS,
        usedHint: Boolean(entry.state.revealedHint),
        grid: allowGrid ? entry.state.attempts.map((a) => a.states) : null,
      };
    };

    const meFinishedDaily = Boolean(myTodayDaily && myTodayDaily.row.status === 'finished');
    const dailyDuel: WordleDailyDuelDto = {
      date: todayDate,
      me: buildDuelSide(request.currentUser.name, myTodayDaily, meFinishedDaily),
      partner: partnerUser
        ? buildDuelSide(
            partnerUser.name,
            partnerTodayDaily,
            meFinishedDaily &&
              Boolean(partnerTodayDaily && partnerTodayDaily.row.status === 'finished'),
          )
        : null,
    };

    const streaks = computeDailyStreaks(dailyWonDates, todayDate);
    const pendingCount = activeMatches.filter((m) => m.canGuess).length;

    const response: WordleListResponse = {
      activeMatches,
      recentMatches,
      pendingCount,
      dailyDuel,
      stats: {
        played,
        guessed,
        pvpWins,
        dailyStreak: streaks.current,
        bestDailyStreak: streaks.best,
        distribution,
      },
    };
    return response;
  });

  app.get('/api/games/wordle/matches/:id', { preHandler: [requireAuth] }, async (request) => {
    const { id } = idParamSchema.parse(request.params);
    const row = getParticipantMatch(db, id, request.currentUser.id);
    const usersMap = loadUsersMap(db);
    return { match: toWordleDto(row, request.currentUser.id, usersMap) };
  });

  app.post('/api/games/wordle/matches', { preHandler: [requireAuth] }, async (request, reply) => {
    const input = createWordleMatchSchema.parse(request.body);
    const userId = request.currentUser.id;
    const ts = now();
    const usersMap = loadUsersMap(db);

    let player2Id: string | null = null;
    let turnPlayer: 'p1' | 'p2' = 'p1';
    let secretWord: string;
    let dailyDate: string | null = null;
    const dbMode: 'pvp' | 'bot' = input.mode === 'pvp' ? 'pvp' : 'bot';

    if (input.mode === 'pvp') {
      const partner = db.select().from(users).where(ne(users.id, userId)).get();
      if (!partner) {
        throw new HttpError(400, 'Партнёр ещё не создан в приложении');
      }
      player2Id = partner.id;
      turnPlayer = 'p2';
      secretWord = normalizeRuWord(input.secretWord!);
    } else if (input.mode === 'daily') {
      dailyDate = currentMoscowDate(ts);
      // Reuse existing today's daily match for this user so daily duel stays 1-per-day
      const existingDailyRows = db
        .select()
        .from(gameMatches)
        .where(and(eq(gameMatches.gameId, GAME_ID), eq(gameMatches.player1Id, userId)))
        .orderBy(desc(gameMatches.createdAt))
        .all();
      for (const existing of existingDailyRows) {
        if (existing.status === 'abandoned') continue;
        const st = parseState(existing.stateJson);
        if (st.variant === 'daily' && st.dailyDate === dailyDate) {
          return reply.code(200).send({ match: toWordleDto(existing, userId, usersMap) });
        }
      }
      secretWord = pickDailyWord(dailyDate);
    } else {
      secretWord = pickRandomWord();
    }

    const cleanWager = input.mode === 'pvp' && input.wager?.trim() ? input.wager.trim() : null;

    const state: WordleInternalState = {
      variant: input.mode,
      secretWord,
      hint: input.hint?.trim() ? input.hint.trim() : null,
      dailyDate,
      attempts: [],
      wonByGuesser: null,
      wager: cleanWager,
      wagerCouponId: null,
      lastReaction: null,
    };

    const id = generateId('gm');
    db.insert(gameMatches)
      .values({
        id,
        gameId: GAME_ID,
        mode: dbMode,
        status: 'playing',
        player1Id: userId,
        player2Id,
        turnPlayer,
        winnerRole: null,
        stateJson: JSON.stringify(state),
        createdAt: ts,
        updatedAt: ts,
        finishedAt: null,
      })
      .run();

    hub?.broadcastSync({ entities: ['games'], actorId: userId });

    if (input.mode === 'pvp') {
      push?.notifyPartner({
        actorId: userId,
        category: 'games',
        title: '5 букв',
        body: `${request.currentUser.name} загадал(а) слово из 5 букв — попробуй угадать!`,
        url: '/games',
        tag: `game:wordle:${id}`,
      });
    }

    const created = db.select().from(gameMatches).where(eq(gameMatches.id, id)).get()!;
    return reply.code(201).send({ match: toWordleDto(created, userId, usersMap) });
  });

  app.post(
    '/api/games/wordle/matches/:id/guess',
    { preHandler: [requireAuth] },
    async (request) => {
      const { id } = idParamSchema.parse(request.params);
      const input = submitWordleGuessSchema.parse(request.body);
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

        const state = parseState(row.stateJson);
        const isPvp = state.variant === 'pvp';
        const guesserId = isPvp ? row.player2Id : row.player1Id;
        if (guesserId !== userId) {
          throw new HttpError(403, 'Это слово отгадывает ваш партнёр');
        }

        if (state.attempts.length >= WORDLE_MAX_ATTEMPTS) {
          throw new HttpError(400, 'Попытки закончились');
        }

        const word = normalizeRuWord(input.word);
        const states = evaluateWordleGuess(state.secretWord, word);
        state.attempts.push({ word, states });

        const isExact = word === state.secretWord;
        const outOfAttempts = state.attempts.length >= WORDLE_MAX_ATTEMPTS;

        let status: WordleStatus = 'playing';
        let winnerRole: 'p1' | 'p2' | null = null;
        let finishedAt: number | null = null;

        if (isExact) {
          status = 'finished';
          state.wonByGuesser = true;
          winnerRole = isPvp ? 'p2' : 'p1';
          finishedAt = ts;
        } else if (outOfAttempts) {
          status = 'finished';
          state.wonByGuesser = false;
          winnerRole = isPvp ? 'p1' : 'p2'; // in bot mode, p2 is bot
          finishedAt = ts;
        }

        tx.update(gameMatches)
          .set({
            status,
            winnerRole,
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
      });

      if (updated.mode === 'pvp' && nextStatus === 'finished') {
        const finalState = parseState(updated.stateJson);
        push?.notifyPartner({
          actorId: userId,
          category: 'games',
          title: '5 букв',
          body: finalState.wonByGuesser
            ? `${request.currentUser.name} угадал(а) твоё слово за ${finalState.attempts.length} попыт.`
            : `${request.currentUser.name} не угадал(а) твоё слово`,
          url: '/games',
          tag: `game:wordle:${updated.id}`,
        });
      }

      const usersMap = loadUsersMap(db);
      return { match: toWordleDto(updated, userId, usersMap) };
    },
  );

  app.post(
    '/api/games/wordle/matches/:id/abandon',
    { preHandler: [requireAuth] },
    async (request) => {
      const { id } = idParamSchema.parse(request.params);
      const userId = request.currentUser.id;
      const row = getParticipantMatch(db, id, userId);

      if (row.status === 'finished' || row.status === 'abandoned') {
        const usersMap = loadUsersMap(db);
        return { match: toWordleDto(row, userId, usersMap) };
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
      return { match: toWordleDto(updated, userId, usersMap) };
    },
  );

  app.post(
    '/api/games/wordle/matches/:id/reaction',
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
      return { match: toWordleDto(updated, userId, usersMap) };
    },
  );

  app.post(
    '/api/games/wordle/matches/:id/claim-wager',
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
            description: 'Выиграно в «5 букв»',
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
        title: '5 букв · купон',
        body: `${request.currentUser.name} забрал(а) выигрышный купон: «${wagerText}»`,
        url: '/together?tab=coupons',
        tag: `game:wordle:wager:${id}`,
      });

      const usersMap = loadUsersMap(db);
      return { match: toWordleDto(updated, userId, usersMap), couponId };
    },
  );

  app.post('/api/games/wordle/matches/:id/hint', { preHandler: [requireAuth] }, async (request) => {
    const { id } = idParamSchema.parse(request.params);
    const userId = request.currentUser.id;
    const row = getParticipantMatch(db, id, userId);

    if (row.status !== 'playing') {
      throw new HttpError(409, 'Партия уже завершена');
    }
    const state = parseState(row.stateJson);
    if (state.variant === 'pvp') {
      throw new HttpError(400, 'Подсказка доступна только в «Слове дня» и тренировке');
    }
    if (state.revealedHint) {
      const usersMap = loadUsersMap(db);
      return { match: toWordleDto(row, userId, usersMap) };
    }

    // Find indices not yet guessed green
    const solvedIndices = new Set<number>();
    for (const att of state.attempts) {
      for (let i = 0; i < WORDLE_WORD_LENGTH; i += 1) {
        if (att.states[i] === 'correct') solvedIndices.add(i);
      }
    }
    const candidates: number[] = [];
    for (let i = 0; i < WORDLE_WORD_LENGTH; i += 1) {
      if (!solvedIndices.has(i)) candidates.push(i);
    }
    const chosenIndex = candidates.length > 0 ? candidates[0]! : 0;
    const letter = state.secretWord[chosenIndex]!;
    state.revealedHint = { index: chosenIndex, letter };

    const ts = now();
    db.update(gameMatches)
      .set({ stateJson: JSON.stringify(state), updatedAt: ts })
      .where(eq(gameMatches.id, id))
      .run();

    const updated = db.select().from(gameMatches).where(eq(gameMatches.id, id)).get()!;
    const usersMap = loadUsersMap(db);
    return { match: toWordleDto(updated, userId, usersMap) };
  });
}
