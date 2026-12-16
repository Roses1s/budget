import { describe, expect, it } from 'vitest';
import {
  WORDLE_RU_WORDS,
  evaluateWordleGuess,
  isPlausibleRuFiveLetterWord,
  isValidRuFiveLetterWord,
  normalizeRuWord,
  pickDailyWord,
} from './wordle.js';
import { checkGomokuWin, chooseGomokuBotMove, createEmptyGomokuBoard } from './gomoku.js';
import {
  QUIZ_QUESTION_BANK,
  getQuizVerdict,
  resolveQuizTemplateOptions,
  scoreQuizAttempt,
} from './quiz.js';

describe('Wave 4 shared game engines', () => {
  it('validates Wordle dictionary, Ё normalization, daily determinism, and duplicate letter scoring', () => {
    expect(WORDLE_RU_WORDS.length).toBeGreaterThan(250);
    for (const w of WORDLE_RU_WORDS) {
      expect(w).toHaveLength(5);
      expect(isValidRuFiveLetterWord(w)).toBe(true);
    }

    expect(normalizeRuWord('ёжики')).toBe('ЕЖИКИ');
    expect(pickDailyWord('2026-12-15')).toBe(pickDailyWord('2026-12-15'));

    // Exact match
    expect(evaluateWordleGuess('АРБУЗ', 'арбуз')).toEqual([
      'correct',
      'correct',
      'correct',
      'correct',
      'correct',
    ]);

    // Duplicate letter handling: secret КАКАО has 2 А and 2 К
    // Guess ААААА -> only positions 1 and 3 are correct; positions 0, 2, 4 must be absent (no extra А left!)
    expect(evaluateWordleGuess('КАКАО', 'ААААА')).toEqual([
      'absent',
      'correct',
      'absent',
      'correct',
      'absent',
    ]);

    // Partial present + absent for duplicate letter: secret МОРОЗ (two О at 1 and 3), guess ОКОЛО (О at 0, 2, 4)
    expect(evaluateWordleGuess('МОРОЗ', 'ОКОЛО')).toEqual([
      'present',
      'absent',
      'present',
      'absent',
      'absent',
    ]);
  });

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

  it('Wave B shared helpers: Gomoku 11x11, Wordle plausibility, Quiz 72-question bank & sync verdict', () => {
    const b11 = createEmptyGomokuBoard(11);
    expect(b11).toHaveLength(11);
    expect(b11[0]).toHaveLength(11);
    for (let i = 0; i < 5; i += 1) b11[5]![2 + i] = 1;
    expect(checkGomokuWin(b11, 4, 5, 1)).toHaveLength(5);

    expect(isPlausibleRuFiveLetterWord('АРБУЗ')).toBe(true);
    expect(isPlausibleRuFiveLetterWord('ЪЪЪЪЪ')).toBe(false);
    expect(isPlausibleRuFiveLetterWord('БВГДЖ')).toBe(false);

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
});
