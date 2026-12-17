import { describe, expect, it } from 'vitest';
import { checkGomokuWin, chooseGomokuBotMove, createEmptyGomokuBoard } from './gomoku.js';
import { GAME_SHORT_TITLES, pluralizeRu } from './overview-constants.js';
import {
  QUIZ_QUESTION_BANK,
  getQuizVerdict,
  normalizeQuizPrompt,
  pickFreshQuizTemplates,
  resolveQuizTemplateOptions,
  scoreQuizAttempt,
} from './quiz.js';

describe('Wave 4 shared game engines', () => {
  it('detects Gomoku 5-in-a-row on diagonals/axes and bot wins or blocks immediately', () => {
    const board = createEmptyGomokuBoard();
    for (let i = 0; i < 5; i += 1) {
      board[3 + i]![4 + i] = 1;
    }
    const win = checkGomokuWin(board, 6, 5, 1);
    expect(win).not.toBeNull();
    expect(win!.length).toBe(5);

    // Bot immediately takes 5th winning stone
    const b2 = createEmptyGomokuBoard();
    b2[7]![4] = 2;
    b2[7]![5] = 2;
    b2[7]![6] = 2;
    b2[7]![7] = 2;
    const winMove = chooseGomokuBotMove(b2, 2, 'hard');
    expect(winMove.y).toBe(7);
    expect([3, 8]).toContain(winMove.x);

    // Bot blocks human's open 4-in-a-row
    const b3 = createEmptyGomokuBoard();
    b3[5]![5] = 1;
    b3[5]![6] = 1;
    b3[5]![7] = 1;
    b3[5]![8] = 1;
    const blockMove = chooseGomokuBotMove(b3, 2, 'hard');
    expect(blockMove.y).toBe(5);
    expect([4, 9]).toContain(blockMove.x);
  });

  it('scores Quiz rounds and provides valid question bank', () => {
    expect(QUIZ_QUESTION_BANK.length).toBeGreaterThanOrEqual(20);
    for (const q of QUIZ_QUESTION_BANK) {
      expect(q.options).toHaveLength(4);
    }

    const r1 = scoreQuizAttempt([0, 1, 2, 3, 0], [0, 1, 2, 0, 0]);
    expect(r1).toEqual({ correctCount: 4, totalCount: 5, percent: 80, guesserWon: true });
    expect(getQuizVerdict(100)).toContain('100%');

    const r2 = scoreQuizAttempt([0, 1, 2, 3, 0], [1, 0, 0, 0, 1]);
    expect(r2.guesserWon).toBe(false);
  });

  it('Wave B shared helpers: Gomoku 11x11, Quiz 72-question bank & sync verdict', () => {
    const b11 = createEmptyGomokuBoard(11);
    expect(b11).toHaveLength(11);
    expect(b11[0]).toHaveLength(11);
    for (let i = 0; i < 5; i += 1) b11[5]![2 + i] = 1;
    expect(checkGomokuWin(b11, 4, 5, 1)).toHaveLength(5);

    expect(QUIZ_QUESTION_BANK).toHaveLength(72);
    const categories = new Set(QUIZ_QUESTION_BANK.map((q) => q.category));
    expect(categories).toEqual(new Set(['everyday', 'romance', 'fun', 'who']));
    expect(resolveQuizTemplateOptions(['{p1}', '{p2}', 'Оба', 'Никто'], 'Таня', 'Ваня')).toEqual([
      'Таня',
      'Ваня',
      'Оба',
      'Никто',
    ]);
    expect(getQuizVerdict(100, 'sync')).toContain('синхронизация');
  });

  it('pickFreshQuizTemplates avoids recently used prompts and cycles when exhausted', () => {
    const whoTemplates = QUIZ_QUESTION_BANK.filter((q) => q.category === 'who');
    expect(whoTemplates).toHaveLength(18);

    // Mark 15 of 18 as used -> picks the 3 fresh ones plus 2 cycled
    const used = new Set(whoTemplates.slice(0, 15).map((q) => normalizeQuizPrompt(q.prompt)));
    const expectedFresh = new Set(whoTemplates.slice(15).map((q) => q.id));

    const picked = pickFreshQuizTemplates({
      count: 5,
      category: 'who',
      usedPrompts: used,
      rng: () => 0.42,
    });
    expect(picked).toHaveLength(5);
    const pickedIds = new Set(picked.map((q) => q.id));
    for (const id of expectedFresh) {
      expect(pickedIds.has(id)).toBe(true);
    }

    // All 18 used -> still returns 5 unique templates (cycled)
    const allUsed = new Set(whoTemplates.map((q) => normalizeQuizPrompt(q.prompt)));
    const cycled = pickFreshQuizTemplates({ count: 5, category: 'who', usedPrompts: allUsed });
    expect(cycled).toHaveLength(5);
    expect(new Set(cycled.map((q) => q.id)).size).toBe(5);
  });

  it('hard Gomoku bot takes an immediate win over blocking opponent 5-in-a-row, and pluralizeRu handles RU forms', () => {
    const board = createEmptyGomokuBoard(11);
    // Human (1) has 4 in a row near center (row 5, cols 3..6)
    for (let x = 3; x <= 6; x += 1) board[5]![x] = 1;
    // Bot (2) also has 4 in a row on edge (row 0, cols 0..3) — lower center bonus than human!
    for (let x = 0; x <= 3; x += 1) board[0]![x] = 2;

    const move = chooseGomokuBotMove(board, 2, 'hard');
    expect(move).toEqual({ x: 4, y: 0 });

    expect(pluralizeRu(1, 'ход', 'хода', 'ходов')).toBe('ход');
    expect(pluralizeRu(2, 'ход', 'хода', 'ходов')).toBe('хода');
    expect(pluralizeRu(5, 'ход', 'хода', 'ходов')).toBe('ходов');
    expect(pluralizeRu(11, 'ход', 'хода', 'ходов')).toBe('ходов');
    expect(pluralizeRu(21, 'ход', 'хода', 'ходов')).toBe('ход');
    expect(pluralizeRu(24, 'ход', 'хода', 'ходов')).toBe('хода');
    expect(pluralizeRu(112, 'ход', 'хода', 'ходов')).toBe('ходов');
    expect(GAME_SHORT_TITLES.quiz).toBe('Викторина');
  });
});
