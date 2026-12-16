import {
  type GamesAttentionResponse,
  type GomokuMatchDto,
  type QuizMatchDto,
  type WordleMatchDto,
} from '@budget/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTestHarness, type TestHarness } from './test-helpers.js';

describe('Wave 4 Mini-Games API (Wordle, Gomoku, Couple Quiz & Attention)', () => {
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

  it('Wordle PvP never leaks secretWord to guesser while playing, and reveals it after finish', async () => {
    const createRes = await harness.app.inject({
      method: 'POST',
      url: '/api/games/wordle/matches',
      headers: { cookie: vanyaCookie },
      payload: { mode: 'pvp', secretWord: 'котик', hint: 'Мяу' },
    });
    expect(createRes.statusCode).toBe(201);
    const created = (createRes.json() as { match: WordleMatchDto }).match;
    expect(created.role).toBe('setter');
    expect(created.secretWord).toBe('КОТИК');

    // Attention shows pending wordle for Tanya
    const attRes = await harness.app.inject({
      method: 'GET',
      url: '/api/games/attention',
      headers: { cookie: tanyaCookie },
    });
    expect(attRes.statusCode).toBe(200);
    const att = attRes.json() as GamesAttentionResponse;
    expect(att.byGame.wordle).toBe(1);
    expect(att.pendingItem?.gameId).toBe('wordle');

    // Tanya fetches the match: secretWord MUST be null (zero leak!)
    const tanyaGet = await harness.app.inject({
      method: 'GET',
      url: `/api/games/wordle/matches/${created.id}`,
      headers: { cookie: tanyaCookie },
    });
    const tanyaMatch = (tanyaGet.json() as { match: WordleMatchDto }).match;
    expect(tanyaMatch.role).toBe('guesser');
    expect(tanyaMatch.secretWord).toBeNull();
    expect(tanyaMatch.canGuess).toBe(true);
    expect(JSON.stringify(tanyaMatch)).not.toContain('КОТИК');

    // Tanya guesses wrong once, then right
    const g1 = await harness.app.inject({
      method: 'POST',
      url: `/api/games/wordle/matches/${created.id}/guess`,
      headers: { cookie: tanyaCookie },
      payload: { word: 'арбуз' },
    });
    expect(g1.statusCode).toBe(200);
    const afterG1 = (g1.json() as { match: WordleMatchDto }).match;
    expect(afterG1.status).toBe('playing');
    expect(afterG1.secretWord).toBeNull();

    const g2 = await harness.app.inject({
      method: 'POST',
      url: `/api/games/wordle/matches/${created.id}/guess`,
      headers: { cookie: tanyaCookie },
      payload: { word: 'КОТИК' },
    });
    expect(g2.statusCode).toBe(200);
    const afterG2 = (g2.json() as { match: WordleMatchDto }).match;
    expect(afterG2.status).toBe('finished');
    expect(afterG2.wonByGuesser).toBe(true);
    expect(afterG2.winnerId).toBe(tanyaId);
    expect(afterG2.secretWord).toBe('КОТИК');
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

    // Winner claims wager as a coupon
    const claimRes = await harness.app.inject({
      method: 'POST',
      url: `/api/games/gomoku/matches/${gm.id}/claim-wager`,
      headers: { cookie: vanyaCookie },
    });
    expect(claimRes.statusCode).toBe(200);
    const claimed = claimRes.json() as { match: GomokuMatchDto; couponId: string };
    expect(claimed.couponId).toBeTruthy();
    expect(claimed.match.wagerCouponId).toBe(claimed.couponId);

    // Rematch swaps first mover (Tanya becomes p1 / X!)
    const rematchRes = await harness.app.inject({
      method: 'POST',
      url: `/api/games/gomoku/matches/${gm.id}/rematch`,
      headers: { cookie: vanyaCookie },
    });
    expect(rematchRes.statusCode).toBe(201);
    const rematch = (rematchRes.json() as { match: GomokuMatchDto }).match;
    expect(rematch.mySymbol).toBe(2); // Vanya is now O, Tanya goes first as X!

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
});
