import {
  type GomokuListResponse,
  type GomokuMatchDto,
  type QuizListResponse,
  type QuizMatchDto,
} from '@budget/shared';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { gameMatches } from '../db/schema.js';
import { createTestHarness, type TestHarness } from './test-helpers.js';

describe('Wave 4 Mini-Games API (Gomoku, Couple Quiz & Overview)', () => {
  let harness: TestHarness;
  let vanyaCookie: string;
  let tanyaCookie: string;
  let vanyaId: string;
  let tanyaId: string;

  beforeEach(async () => {
    harness = await createTestHarness();
    vanyaCookie = await harness.loginAs('vanya@tanyavanya.ru', 'Password123!');
    tanyaCookie = await harness.loginAs('tanya@tanyavanya.ru', 'Password456!');
    const vMe = await harness.app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { cookie: vanyaCookie },
    });
    const tMe = await harness.app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { cookie: tanyaCookie },
    });
    vanyaId = (vMe.json() as { user: { id: string } }).user.id;
    tanyaId = (tMe.json() as { user: { id: string } }).user.id;
  });

  afterEach(async () => {
    await harness.close();
  });

  it('Gomoku supports PvP 5-in-a-row win detection and instant bot replies', async () => {
    // Bot match
    const botCreate = await harness.app.inject({
      method: 'POST',
      url: '/api/games/gomoku/matches',
      headers: { cookie: vanyaCookie },
      payload: { mode: 'bot', botDifficulty: 'medium' },
    });
    expect(botCreate.statusCode).toBe(201);
    const botMatch = (botCreate.json() as { match: GomokuMatchDto }).match;

    const botMoveRes = await harness.app.inject({
      method: 'POST',
      url: `/api/games/gomoku/matches/${botMatch.id}/move`,
      headers: { cookie: vanyaCookie },
      payload: { x: 7, y: 7 },
    });
    expect(botMoveRes.statusCode).toBe(200);
    const afterBot = (botMoveRes.json() as { match: GomokuMatchDto }).match;
    expect(afterBot.moveCount).toBe(2); // Vanya + bot
    expect(afterBot.isMyTurn).toBe(true);

    // PvP match: Vanya builds 5 in a row horizontally at row 0
    const pvpCreate = await harness.app.inject({
      method: 'POST',
      url: '/api/games/gomoku/matches',
      headers: { cookie: vanyaCookie },
      payload: { mode: 'pvp' },
    });
    const pvpId = (pvpCreate.json() as { match: GomokuMatchDto }).match.id;

    for (let i = 0; i < 4; i += 1) {
      await harness.app.inject({
        method: 'POST',
        url: `/api/games/gomoku/matches/${pvpId}/move`,
        headers: { cookie: vanyaCookie },
        payload: { x: i, y: 0 },
      });
      await harness.app.inject({
        method: 'POST',
        url: `/api/games/gomoku/matches/${pvpId}/move`,
        headers: { cookie: tanyaCookie },
        payload: { x: i, y: 1 },
      });
    }

    const winningRes = await harness.app.inject({
      method: 'POST',
      url: `/api/games/gomoku/matches/${pvpId}/move`,
      headers: { cookie: vanyaCookie },
      payload: { x: 4, y: 0 },
    });
    expect(winningRes.statusCode).toBe(200);
    const won = (winningRes.json() as { match: GomokuMatchDto }).match;
    expect(won.status).toBe('finished');
    expect(won.winnerId).toBe(vanyaId);
    expect(won.winningLine?.length).toBe(5);
  });

  it('Quiz hides correctIndex from guesser before submission and scores accurately', async () => {
    const createRes = await harness.app.inject({
      method: 'POST',
      url: '/api/games/quiz/matches',
      headers: { cookie: vanyaCookie },
      payload: {
        title: 'О Ване',
        questions: [
          { prompt: 'Любимый напиток?', options: ['Кофе', 'Чай'], correctIndex: 0 },
          { prompt: 'Любимое время года?', options: ['Лето', 'Зима'], correctIndex: 1 },
          { prompt: 'Любимый жанр?', options: ['Комедия', 'Фантастика'], correctIndex: 1 },
        ],
      },
    });
    expect(createRes.statusCode).toBe(201);
    const created = (createRes.json() as { match: QuizMatchDto }).match;
    expect(created.questions[0]!.correctIndex).toBe(0);

    // Tanya sees null correctIndex while playing
    const tanyaGet = await harness.app.inject({
      method: 'GET',
      url: `/api/games/quiz/matches/${created.id}`,
      headers: { cookie: tanyaCookie },
    });
    const tanyaQuiz = (tanyaGet.json() as { match: QuizMatchDto }).match;
    expect(tanyaQuiz.canSubmit).toBe(true);
    expect(tanyaQuiz.questions.every((q) => q.correctIndex === null)).toBe(true);

    // Tanya answers 2 of 3 correctly (67% >= 60% -> guesser wins!)
    const submitRes = await harness.app.inject({
      method: 'POST',
      url: `/api/games/quiz/matches/${created.id}/submit`,
      headers: { cookie: tanyaCookie },
      payload: { answers: [0, 0, 1] },
    });
    expect(submitRes.statusCode).toBe(200);
    const finished = (submitRes.json() as { match: QuizMatchDto }).match;
    expect(finished.status).toBe('finished');
    expect(finished.correctCount).toBe(2);
    expect(finished.percent).toBe(67);
    expect(finished.winnerId).toBe(tanyaId);
    expect(finished.questions.map((q) => q.correctIndex)).toEqual([0, 1, 1]);
  });

  it('Quiz hides correctIndex from guesser after abandon in classic and sync modes', async () => {
    const sampleQuestions = [
      { prompt: 'Любимый напиток?', options: ['Кофе', 'Чай'], correctIndex: 0 },
      { prompt: 'Любимое время года?', options: ['Лето', 'Зима'], correctIndex: 1 },
      { prompt: 'Любимый жанр?', options: ['Комедия', 'Фантастика'], correctIndex: 1 },
    ];

    const syncWithWager = await harness.app.inject({
      method: 'POST',
      url: '/api/games/quiz/matches',
      headers: { cookie: vanyaCookie },
      payload: { mode: 'sync', wager: 'Кофе в постель', questions: sampleQuestions },
    });
    expect(syncWithWager.statusCode).toBe(400);

    for (const mode of ['classic', 'sync'] as const) {
      const createRes = await harness.app.inject({
        method: 'POST',
        url: '/api/games/quiz/matches',
        headers: { cookie: vanyaCookie },
        payload: { mode, questions: sampleQuestions },
      });
      expect(createRes.statusCode).toBe(201);
      const created = (createRes.json() as { match: QuizMatchDto }).match;
      expect(created.wager).toBeNull();
      const matchId = created.id;

      // Guesser abandons before submitting -> correctIndex must remain hidden (null)
      const abandonRes = await harness.app.inject({
        method: 'POST',
        url: `/api/games/quiz/matches/${matchId}/abandon`,
        headers: { cookie: tanyaCookie },
      });
      expect(abandonRes.statusCode).toBe(200);
      const abandonedForTanya = (abandonRes.json() as { match: QuizMatchDto }).match;
      expect(abandonedForTanya.status).toBe('abandoned');
      expect(abandonedForTanya.questions.every((q) => q.correctIndex === null)).toBe(true);

      // Subsequent GET by guesser also keeps answers hidden
      const tanyaGet = await harness.app.inject({
        method: 'GET',
        url: `/api/games/quiz/matches/${matchId}`,
        headers: { cookie: tanyaCookie },
      });
      expect(tanyaGet.statusCode).toBe(200);
      const tanyaDto = (tanyaGet.json() as { match: QuizMatchDto }).match;
      expect(tanyaDto.questions.every((q) => q.correctIndex === null)).toBe(true);

      // Author still sees their own answers
      const vanyaGet = await harness.app.inject({
        method: 'GET',
        url: `/api/games/quiz/matches/${matchId}`,
        headers: { cookie: vanyaCookie },
      });
      expect(vanyaGet.statusCode).toBe(200);
      const vanyaDto = (vanyaGet.json() as { match: QuizMatchDto }).match;
      expect(vanyaDto.questions.map((q) => q.correctIndex)).toEqual([0, 1, 1]);
    }
  });

  it('a player who abandons a wagered quiz forfeits the wager instead of cancelling it (G-054)', async () => {
    const questions = [
      { prompt: 'Вопрос один?', options: ['А', 'Б'], correctIndex: 0 },
      { prompt: 'Вопрос два?', options: ['А', 'Б'], correctIndex: 1 },
      { prompt: 'Вопрос три?', options: ['А', 'Б'], correctIndex: 0 },
    ];
    const createRes = await harness.app.inject({
      method: 'POST',
      url: '/api/games/quiz/matches',
      headers: { cookie: vanyaCookie },
      payload: { mode: 'classic', wager: 'Массаж', questions },
    });
    expect(createRes.statusCode).toBe(201);
    const created = (createRes.json() as { match: QuizMatchDto }).match;

    const abandonRes = await harness.app.inject({
      method: 'POST',
      url: `/api/games/quiz/matches/${created.id}/abandon`,
      headers: { cookie: tanyaCookie },
    });
    expect(abandonRes.statusCode).toBe(200);
    const forfeited = (abandonRes.json() as { match: QuizMatchDto }).match;
    expect(forfeited.status).toBe('finished');
    expect(forfeited.winnerId).toBe(vanyaId);
    expect(forfeited.wager).toBe('Массаж');
    expect(forfeited.percent).toBeNull();
    expect(forfeited.questions.every((question) => question.correctIndex === null)).toBe(true);

    const claimRes = await harness.app.inject({
      method: 'POST',
      url: `/api/games/quiz/matches/${created.id}/claim-wager`,
      headers: { cookie: vanyaCookie },
    });
    expect(claimRes.statusCode).toBe(201);
  });

  it('Quiz retries a rematch when its previously linked rematch was abandoned (G-054)', async () => {
    const questions = [
      { prompt: 'Вопрос один?', options: ['А', 'Б'], correctIndex: 0 },
      { prompt: 'Вопрос два?', options: ['А', 'Б'], correctIndex: 1 },
      { prompt: 'Вопрос три?', options: ['А', 'Б'], correctIndex: 0 },
    ];
    const createRes = await harness.app.inject({
      method: 'POST',
      url: '/api/games/quiz/matches',
      headers: { cookie: vanyaCookie },
      payload: { mode: 'classic', questions },
    });
    expect(createRes.statusCode).toBe(201);
    const original = (createRes.json() as { match: QuizMatchDto }).match;

    await harness.app.inject({
      method: 'POST',
      url: `/api/games/quiz/matches/${original.id}/abandon`,
      headers: { cookie: vanyaCookie },
    });
    const firstRes = await harness.app.inject({
      method: 'POST',
      url: `/api/games/quiz/matches/${original.id}/rematch`,
      headers: { cookie: vanyaCookie },
      payload: { mode: 'classic', questions },
    });
    expect(firstRes.statusCode).toBe(201);
    const firstRematch = (firstRes.json() as { match: QuizMatchDto }).match;

    await harness.app.inject({
      method: 'POST',
      url: `/api/games/quiz/matches/${firstRematch.id}/abandon`,
      headers: { cookie: vanyaCookie },
    });
    const retryRes = await harness.app.inject({
      method: 'POST',
      url: `/api/games/quiz/matches/${original.id}/rematch`,
      headers: { cookie: vanyaCookie },
      payload: { mode: 'classic', questions },
    });
    expect(retryRes.statusCode).toBe(201);
    const retryRematch = (retryRes.json() as { match: QuizMatchDto }).match;
    expect(retryRematch.id).not.toBe(firstRematch.id);
    expect(retryRematch.status).toBe('playing');
  });

  it('Quiz rematch ignores cross-game or foreign rematchMatchId references', async () => {
    const sampleQuestions = [
      { prompt: 'Вопрос 1?', options: ['А', 'Б'], correctIndex: 0 },
      { prompt: 'Вопрос 2?', options: ['А', 'Б'], correctIndex: 1 },
      { prompt: 'Вопрос 3?', options: ['А', 'Б'], correctIndex: 0 },
    ];
    const quizRes = await harness.app.inject({
      method: 'POST',
      url: '/api/games/quiz/matches',
      headers: { cookie: vanyaCookie },
      payload: { mode: 'classic', questions: sampleQuestions },
    });
    const quizId = (quizRes.json() as { match: QuizMatchDto }).match.id;
    await harness.app.inject({
      method: 'POST',
      url: `/api/games/quiz/matches/${quizId}/abandon`,
      headers: { cookie: vanyaCookie },
    });

    const gomokuBotRes = await harness.app.inject({
      method: 'POST',
      url: '/api/games/gomoku/matches',
      headers: { cookie: vanyaCookie },
      payload: { mode: 'bot', botDifficulty: 'easy', boardSize: 11 },
    });
    const gomokuBotId = (gomokuBotRes.json() as { match: GomokuMatchDto }).match.id;

    const row = harness.dbCtx.db
      .select()
      .from(gameMatches)
      .where(eq(gameMatches.id, quizId))
      .get()!;
    const state = JSON.parse(row.stateJson) as Record<string, unknown>;
    state.rematchMatchId = gomokuBotId;
    harness.dbCtx.db
      .update(gameMatches)
      .set({ stateJson: JSON.stringify(state) })
      .where(eq(gameMatches.id, quizId))
      .run();

    const rematchRes = await harness.app.inject({
      method: 'POST',
      url: `/api/games/quiz/matches/${quizId}/rematch`,
      headers: { cookie: tanyaCookie },
      payload: { mode: 'classic', questions: sampleQuestions },
    });
    expect(rematchRes.statusCode).toBe(201);
    const rematch = (rematchRes.json() as { match: QuizMatchDto }).match;
    expect(rematch.id).not.toBe(gomokuBotId);
    expect(rematch.wager).toBeNull();
  });

  it('supports Wave A: overall pair scoreboard, wagers -> coupons, reactions, and Gomoku rematch swap', async () => {
    // Start a PvP Gomoku match with a wager
    const createRes = await harness.app.inject({
      method: 'POST',
      url: '/api/games/gomoku/matches',
      headers: { cookie: vanyaCookie },
      payload: { mode: 'pvp', wager: 'Кофе в постель' },
    });
    expect(createRes.statusCode).toBe(201);
    const gm = (createRes.json() as { match: GomokuMatchDto }).match;
    expect(gm.wager).toBe('Кофе в постель');

    // Send a reaction
    const reactRes = await harness.app.inject({
      method: 'POST',
      url: `/api/games/gomoku/matches/${gm.id}/reaction`,
      headers: { cookie: tanyaCookie },
      payload: { text: 'Хитрый ход!' },
    });
    expect(reactRes.statusCode).toBe(200);
    const gmReacted = (reactRes.json() as { match: GomokuMatchDto }).match;
    expect(gmReacted.lastReaction?.text).toBe('Хитрый ход!');

    // Vanya wins 5-in-a-row horizontally
    for (let i = 0; i < 4; i += 1) {
      await harness.app.inject({
        method: 'POST',
        url: `/api/games/gomoku/matches/${gm.id}/move`,
        headers: { cookie: vanyaCookie },
        payload: { x: i, y: 0 },
      });
      await harness.app.inject({
        method: 'POST',
        url: `/api/games/gomoku/matches/${gm.id}/move`,
        headers: { cookie: tanyaCookie },
        payload: { x: i, y: 1 },
      });
    }
    const winRes = await harness.app.inject({
      method: 'POST',
      url: `/api/games/gomoku/matches/${gm.id}/move`,
      headers: { cookie: vanyaCookie },
      payload: { x: 4, y: 0 },
    });
    expect(winRes.statusCode).toBe(200);
    const finished = (winRes.json() as { match: GomokuMatchDto }).match;
    expect(finished.status).toBe('finished');

    // Winner claims wager as a coupon (unified 201 across all games)
    const claimRes = await harness.app.inject({
      method: 'POST',
      url: `/api/games/gomoku/matches/${gm.id}/claim-wager`,
      headers: { cookie: vanyaCookie },
    });
    expect(claimRes.statusCode).toBe(201);
    const claimed = claimRes.json() as { match: GomokuMatchDto; couponId: string };
    expect(claimed.couponId).toBeTruthy();
    expect(claimed.match.wagerCouponId).toBe(claimed.couponId);

    // Rematch swaps first mover (Tanya becomes p1 / X!) and resets wager uniformly
    const rematchRes = await harness.app.inject({
      method: 'POST',
      url: `/api/games/gomoku/matches/${gm.id}/rematch`,
      headers: { cookie: vanyaCookie },
    });
    expect(rematchRes.statusCode).toBe(201);
    const rematch = (rematchRes.json() as { match: GomokuMatchDto }).match;
    expect(rematch.mySymbol).toBe(2); // Vanya is now O, Tanya goes first as X!
    expect(rematch.wager).toBeNull();

    // Requesting a rematch while a match is still active returns unified 409
    const activeRematchRes = await harness.app.inject({
      method: 'POST',
      url: `/api/games/gomoku/matches/${rematch.id}/rematch`,
      headers: { cookie: vanyaCookie },
    });
    expect(activeRematchRes.statusCode).toBe(409);

    // Check /api/games/attention includes pendingItems for Tanya
    const attRes = await harness.app.inject({
      method: 'GET',
      url: '/api/games/attention',
      headers: { cookie: tanyaCookie },
    });
    expect(attRes.statusCode).toBe(200);
    const att = attRes.json() as { pendingCount: number; pendingItems: Array<{ matchId: string }> };
    expect(att.pendingCount).toBeGreaterThanOrEqual(1);
    expect(att.pendingItems.some((item) => item.matchId === rematch.id)).toBe(true);

    // Check /api/games/overview aggregates pair score
    const ovRes = await harness.app.inject({
      method: 'GET',
      url: '/api/games/overview',
      headers: { cookie: vanyaCookie },
    });
    expect(ovRes.statusCode).toBe(200);
    const ov = ovRes.json() as {
      allTime: { myWins: number; partnerWins: number; total: number };
      byGame: { gomoku: { myWins: number } };
    };
    expect(ov.allTime.myWins).toBe(1);
    expect(ov.allTime.partnerWins).toBe(0);
    expect(ov.byGame.gomoku.myWins).toBe(1);
  });

  it('Wave B: Gomoku 11x11 + moveHistory, Quiz sync blitz & 72-question bank', async () => {
    // 1. Gomoku 11x11 board + bounds + moveHistory + rematch preserving boardSize
    const g11Res = await harness.app.inject({
      method: 'POST',
      url: '/api/games/gomoku/matches',
      headers: { cookie: vanyaCookie },
      payload: { mode: 'pvp', boardSize: 11 },
    });
    expect(g11Res.statusCode).toBe(201);
    const g11 = (g11Res.json() as { match: GomokuMatchDto }).match;
    expect(g11.boardSize).toBe(11);
    expect(g11.board).toHaveLength(11);
    expect(g11.board[0]).toHaveLength(11);

    // Out-of-bounds move on 11x11 must be rejected
    const oobRes = await harness.app.inject({
      method: 'POST',
      url: `/api/games/gomoku/matches/${g11.id}/move`,
      headers: { cookie: vanyaCookie },
      payload: { x: 11, y: 0 },
    });
    expect(oobRes.statusCode).toBe(400);

    // Play quick 5-in-a-row win on 11x11 and verify moveHistory
    for (let i = 0; i < 5; i++) {
      await harness.app.inject({
        method: 'POST',
        url: `/api/games/gomoku/matches/${g11.id}/move`,
        headers: { cookie: vanyaCookie },
        payload: { x: i, y: 0 },
      });
      if (i < 4) {
        await harness.app.inject({
          method: 'POST',
          url: `/api/games/gomoku/matches/${g11.id}/move`,
          headers: { cookie: tanyaCookie },
          payload: { x: i, y: 1 },
        });
      }
    }
    const gListRes = await harness.app.inject({
      method: 'GET',
      url: '/api/games/gomoku/matches',
      headers: { cookie: vanyaCookie },
    });
    const gDone = (gListRes.json() as { recentMatches: GomokuMatchDto[] }).recentMatches.find(
      (m) => m.id === g11.id,
    );
    expect(gDone?.status).toBe('finished');
    expect(gDone?.moveHistory).toHaveLength(9);

    const g11RematchRes = await harness.app.inject({
      method: 'POST',
      url: `/api/games/gomoku/matches/${g11.id}/rematch`,
      headers: { cookie: vanyaCookie },
    });
    expect(g11RematchRes.statusCode).toBe(201);
    expect((g11RematchRes.json() as { match: GomokuMatchDto }).match.boardSize).toBe(11);

    // 2. Quiz Wave B: Sync Blitz mode & 72-question bank
    const syncRes = await harness.app.inject({
      method: 'POST',
      url: '/api/games/quiz/matches',
      headers: { cookie: vanyaCookie },
      payload: {
        mode: 'sync',
        questions: [
          {
            prompt: 'Кто дольше собирается?',
            options: ['Таня', 'Ваня', 'Оба', 'Никто'],
            correctIndex: 0,
          },
          { prompt: 'Море или горы?', options: ['Море', 'Горы', 'Оба', 'Дома'], correctIndex: 1 },
          { prompt: 'Кофе или чай?', options: ['Кофе', 'Чай', 'Какао', 'Вода'], correctIndex: 0 },
        ],
      },
    });
    expect(syncRes.statusCode).toBe(201);
    const syncMatch = (syncRes.json() as { match: QuizMatchDto }).match;
    expect(syncMatch.mode).toBe('sync');

    const syncSubmitRes = await harness.app.inject({
      method: 'POST',
      url: `/api/games/quiz/matches/${syncMatch.id}/submit`,
      headers: { cookie: tanyaCookie },
      payload: { answers: [0, 1, 2] },
    });
    expect(syncSubmitRes.statusCode).toBe(200);
    const syncDone = (syncSubmitRes.json() as { match: QuizMatchDto }).match;
    expect(syncDone.status).toBe('finished');
    expect(syncDone.winnerId).toBeNull();
    expect(syncDone.correctCount).toBe(2);
    expect(syncDone.percent).toBe(67);
  });

  it('enforces single active PvP match in Gomoku on create and rematch from older match (G-032, G-049)', async () => {
    const firstRes = await harness.app.inject({
      method: 'POST',
      url: '/api/games/gomoku/matches',
      headers: { cookie: vanyaCookie },
      payload: { mode: 'pvp', boardSize: 11 },
    });
    expect(firstRes.statusCode).toBe(201);
    const firstId = (firstRes.json() as { match: GomokuMatchDto }).match.id;

    // Second concurrent PvP Gomoku match -> 409
    const dupRes = await harness.app.inject({
      method: 'POST',
      url: '/api/games/gomoku/matches',
      headers: { cookie: tanyaCookie },
      payload: { mode: 'pvp', boardSize: 11 },
    });
    expect(dupRes.statusCode).toBe(409);

    // Abandon first match without rewriting its unchanged no-move state.
    const firstStateBefore = harness.db
      .select({ stateJson: gameMatches.stateJson })
      .from(gameMatches)
      .where(eq(gameMatches.id, firstId))
      .get()!.stateJson;
    const firstAbandon = await harness.app.inject({
      method: 'POST',
      url: `/api/games/gomoku/matches/${firstId}/abandon`,
      headers: { cookie: vanyaCookie },
    });
    expect(firstAbandon.statusCode).toBe(200);
    const firstStateAfter = harness.db
      .select({ stateJson: gameMatches.stateJson })
      .from(gameMatches)
      .where(eq(gameMatches.id, firstId))
      .get()!.stateJson;
    expect(firstStateAfter).toBe(firstStateBefore);
    const secondRes = await harness.app.inject({
      method: 'POST',
      url: '/api/games/gomoku/matches',
      headers: { cookie: tanyaCookie },
      payload: { mode: 'pvp', boardSize: 11 },
    });
    expect(secondRes.statusCode).toBe(201);
    const secondId = (secondRes.json() as { match: GomokuMatchDto }).match.id;

    // Rematch from older match `firstId` while `secondId` is active -> 409
    const staleRematchRes = await harness.app.inject({
      method: 'POST',
      url: `/api/games/gomoku/matches/${firstId}/rematch`,
      headers: { cookie: vanyaCookie },
    });
    expect(staleRematchRes.statusCode).toBe(409);

    // Finish `secondId`, open rematch -> 201, repeat rematch -> 200 (idempotent even while rematch is active)
    await harness.app.inject({
      method: 'POST',
      url: `/api/games/gomoku/matches/${secondId}/abandon`,
      headers: { cookie: tanyaCookie },
    });
    const rematch1 = await harness.app.inject({
      method: 'POST',
      url: `/api/games/gomoku/matches/${secondId}/rematch`,
      headers: { cookie: vanyaCookie },
    });
    expect(rematch1.statusCode).toBe(201);
    const rematchId = (rematch1.json() as { match: GomokuMatchDto }).match.id;

    const rematch2 = await harness.app.inject({
      method: 'POST',
      url: `/api/games/gomoku/matches/${secondId}/rematch`,
      headers: { cookie: tanyaCookie },
    });
    expect(rematch2.statusCode).toBe(200);
    expect((rematch2.json() as { match: GomokuMatchDto }).match.id).toBe(rematchId);

    // If the linked rematch is abandoned, retrying the source creates a fresh rematch.
    const abandonLinkedRematch = await harness.app.inject({
      method: 'POST',
      url: `/api/games/gomoku/matches/${rematchId}/abandon`,
      headers: { cookie: vanyaCookie },
    });
    expect(abandonLinkedRematch.statusCode).toBe(200);
    expect((abandonLinkedRematch.json() as { match: GomokuMatchDto }).match.status).toBe(
      'abandoned',
    );

    const retryRematch = await harness.app.inject({
      method: 'POST',
      url: `/api/games/gomoku/matches/${secondId}/rematch`,
      headers: { cookie: vanyaCookie },
    });
    expect(retryRematch.statusCode).toBe(201);
    const retryMatch = (retryRematch.json() as { match: GomokuMatchDto }).match;
    expect(retryMatch.id).not.toBe(rematchId);
    expect(retryMatch.status).toBe('playing');
    expect(retryMatch.wager).toBeNull();
  });

  it('R3: G-001/G-051/G-052 filters abandoned, splits quiz classic/sync stats & gomoku PvP/bot stats, collects 30 non-abandoned usedPrompts', async () => {
    const baseTs = harness.getTime();
    const quizRows = [];
    // Insert 35 newer abandoned quiz matches + 1 older finished classic + 1 finished sync
    for (let i = 0; i < 35; i += 1) {
      quizRows.push({
        id: `q-ab-${i}`,
        gameId: 'quiz',
        mode: 'pvp' as const,
        status: 'abandoned' as const,
        player1Id: vanyaId,
        player2Id: tanyaId,
        turnPlayer: 'p2' as const,
        winnerRole: null,
        stateJson: JSON.stringify({
          mode: 'classic',
          title: 'Отменённый',
          questions: [{ prompt: `Отменённый вопрос ${i}?`, options: ['А', 'Б'], correctIndex: 0 }],
          answers: null,
          correctCount: null,
          percent: null,
        }),
        createdAt: baseTs + 1000 + i,
        updatedAt: baseTs + 1000 + i,
        finishedAt: null,
      });
    }
    quizRows.push(
      {
        id: 'q-fin-classic',
        gameId: 'quiz',
        mode: 'pvp' as const,
        status: 'finished' as const,
        player1Id: vanyaId,
        player2Id: tanyaId,
        turnPlayer: 'p2' as const,
        winnerRole: 'p2' as const,
        stateJson: JSON.stringify({
          mode: 'classic',
          title: 'Классика',
          questions: [{ prompt: 'Живой вопрос классики?', options: ['А', 'Б'], correctIndex: 0 }],
          answers: [0],
          correctCount: 1,
          percent: 80,
        }),
        createdAt: baseTs,
        updatedAt: baseTs,
        finishedAt: baseTs,
      },
      {
        id: 'q-fin-sync',
        gameId: 'quiz',
        mode: 'pvp' as const,
        status: 'finished' as const,
        player1Id: vanyaId,
        player2Id: tanyaId,
        turnPlayer: 'p2' as const,
        winnerRole: null,
        stateJson: JSON.stringify({
          mode: 'sync',
          title: 'Блиц',
          questions: [{ prompt: 'Живой вопрос блица?', options: ['А', 'Б'], correctIndex: 0 }],
          answers: [0],
          correctCount: 1,
          percent: 20,
        }),
        createdAt: baseTs + 1,
        updatedAt: baseTs + 1,
        finishedAt: baseTs + 1,
      },
    );
    harness.dbCtx.db.insert(gameMatches).values(quizRows).run();

    const quizList = (
      await harness.app.inject({
        method: 'GET',
        url: '/api/games/quiz/matches',
        headers: { cookie: vanyaCookie },
      })
    ).json() as QuizListResponse;
    expect(quizList.recentMatches).toHaveLength(2);
    expect(quizList.usedPrompts).toContain('живой вопрос классики');
    expect(quizList.usedPrompts).toContain('живой вопрос блица');
    expect(quizList.usedPrompts).not.toContain('отменённый вопрос 0?');
    expect(quizList.stats).toEqual({
      completed: 1,
      avgPercent: 80,
      syncCompleted: 1,
      syncAvgPercent: 20,
    });

    // Gomoku: 1 PvP win, 1 bot win, 1 bot loss, 1 abandoned (unparsed) -> PvP streak null (< 2)
    const validGomokuState = JSON.stringify({
      boardSize: 11,
      botDifficulty: 'easy',
      board: [],
      moveCount: 0,
      lastMove: null,
      moveHistory: [],
      winningLine: null,
    });
    harness.dbCtx.db
      .insert(gameMatches)
      .values([
        {
          id: 'g-ab',
          gameId: 'gomoku',
          mode: 'pvp',
          status: 'abandoned',
          player1Id: vanyaId,
          player2Id: tanyaId,
          turnPlayer: 'p1',
          winnerRole: null,
          stateJson: 'INVALID_JSON_MUST_NOT_BE_PARSED',
          createdAt: baseTs,
          updatedAt: baseTs,
          finishedAt: null,
        },
        {
          id: 'g-pvp-1',
          gameId: 'gomoku',
          mode: 'pvp',
          status: 'finished',
          player1Id: vanyaId,
          player2Id: tanyaId,
          turnPlayer: 'p1',
          winnerRole: 'p1',
          stateJson: validGomokuState,
          createdAt: baseTs,
          updatedAt: baseTs,
          finishedAt: baseTs,
        },
        {
          id: 'g-bot-1',
          gameId: 'gomoku',
          mode: 'bot',
          status: 'finished',
          player1Id: vanyaId,
          player2Id: null,
          turnPlayer: 'p1',
          winnerRole: 'p1',
          stateJson: validGomokuState,
          createdAt: baseTs + 1,
          updatedAt: baseTs + 1,
          finishedAt: baseTs + 1,
        },
        {
          id: 'g-bot-2',
          gameId: 'gomoku',
          mode: 'bot',
          status: 'finished',
          player1Id: vanyaId,
          player2Id: null,
          turnPlayer: 'p2',
          winnerRole: 'p2',
          stateJson: validGomokuState,
          createdAt: baseTs + 2,
          updatedAt: baseTs + 2,
          finishedAt: baseTs + 2,
        },
      ])
      .run();

    const gList = (
      await harness.app.inject({
        method: 'GET',
        url: '/api/games/gomoku/matches',
        headers: { cookie: vanyaCookie },
      })
    ).json() as GomokuListResponse;
    expect(gList.stats).toEqual({
      played: 3,
      wins: 2,
      pvpWins: 1,
      pvpPlayed: 1,
      pvpLosses: 0,
      pvpDraws: 0,
      pvpCurrentStreak: null,
      botWins: 1,
      botLosses: 1,
      botDraws: 0,
    });
  });
});
