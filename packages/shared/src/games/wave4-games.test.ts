import { describe, expect, it } from 'vitest';
import { checkGomokuWin, chooseGomokuBotMove, createEmptyGomokuBoard } from './gomoku.js';
import { GAME_SLUGS } from './attention.js';
import {
  GAME_SHORT_TITLES,
  GAME_WAGER_MAX_LENGTH,
  QUIZ_TEMPLATE_COUNT,
  pluralizeRu,
} from './overview-constants.js';
import { gamesHistoryQuerySchema, gameWagerFieldSchema } from './overview.js';
import {
  QUIZ_QUESTION_BANK,
  createQuizCustomQuestionSchema,
  createQuizMatchSchema,
  getQuizVerdict,
  normalizeQuizPrompt,
  pickFreshQuizTemplates,
  rematchQuizMatchSchema,
  resolveQuizOptions,
  resolveQuizTemplateOptions,
  scoreQuizAttempt,
} from './quiz.js';

function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    return state / 0x1_0000_0000;
  };
}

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
    const winMove = chooseGomokuBotMove(b2, 2, 'hard', createSeededRng(1));
    expect(winMove.y).toBe(7);
    expect([3, 8]).toContain(winMove.x);

    // Bot blocks human's open 4-in-a-row
    const b3 = createEmptyGomokuBoard();
    b3[5]![5] = 1;
    b3[5]![6] = 1;
    b3[5]![7] = 1;
    b3[5]![8] = 1;
    const blockMove = chooseGomokuBotMove(b3, 2, 'hard', createSeededRng(2));
    expect(blockMove.y).toBe(5);
    expect([4, 9]).toContain(blockMove.x);
  });

  it('uses injected Gomoku randomness and returns null when the board is full', () => {
    const board = createEmptyGomokuBoard(11);
    board[5]![5] = 1;

    const first = chooseGomokuBotMove(board, 2, 'easy', () => 0);
    const second = chooseGomokuBotMove(board, 2, 'easy', () => 0);
    expect(first).not.toBeNull();
    expect(first).toEqual(second);
    if (first) expect(board[first.y]?.[first.x]).toBe(0);

    const fullBoard = createEmptyGomokuBoard(11);
    for (let y = 0; y < fullBoard.length; y += 1) {
      for (let x = 0; x < fullBoard[y]!.length; x += 1) {
        fullBoard[y]![x] = (x + y) % 2 === 0 ? 1 : 2;
      }
    }
    expect(chooseGomokuBotMove(fullBoard, 2, 'hard', () => 0)).toBeNull();
  });

  it('uses canonical game slugs and the shared wager length contract (G-010)', () => {
    expect(GAME_SLUGS).toEqual(['battleship', 'uno-deluxe', 'gomoku', 'quiz']);
    for (const game of GAME_SLUGS) {
      expect(gamesHistoryQuerySchema.parse({ game }).game).toBe(game);
    }
    expect(gamesHistoryQuerySchema.safeParse({ game: 'unknown' }).success).toBe(false);

    expect(GAME_WAGER_MAX_LENGTH).toBe(80);
    expect(gameWagerFieldSchema.safeParse('x'.repeat(GAME_WAGER_MAX_LENGTH)).success).toBe(true);
    expect(gameWagerFieldSchema.safeParse('x'.repeat(GAME_WAGER_MAX_LENGTH + 1)).success).toBe(
      false,
    );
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

    expect(QUIZ_QUESTION_BANK).toHaveLength(QUIZ_TEMPLATE_COUNT);
    const categories = new Set(QUIZ_QUESTION_BANK.map((q) => q.category));
    expect(categories).toEqual(new Set(['everyday', 'romance', 'fun', 'who']));
    expect(resolveQuizTemplateOptions(['{p1}', '{p2}', 'Оба', 'Никто'], 'Таня', 'Ваня')).toEqual([
      'Таня',
      'Ваня',
      'Оба',
      'Никто',
    ]);
    expect(resolveQuizOptions(['{p1}', '{p2}'], 'Таня', 'Ваня')).toEqual(['Таня', 'Ваня']);
    expect(resolveQuizOptions(['Да', 'Нет', '{p1} и {p2}'], 'Таня', 'Ваня')).toEqual([
      'Да',
      'Нет',
      'Таня и Ваня',
    ]);
    expect(resolveQuizOptions(['{p1} / {p2}'], '{p2}', 'Таня')).toEqual(['{p2} / Таня']);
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
    const cycled = pickFreshQuizTemplates({
      count: 5,
      category: 'who',
      usedPrompts: allUsed,
      rng: createSeededRng(42),
    });
    expect(cycled).toHaveLength(5);
    expect(new Set(cycled.map((q) => q.id)).size).toBe(5);
  });

  it('normalizes Russian quiz prompts and only relaxes exclusions when the pool is too small (G-024)', () => {
    expect(normalizeQuizPrompt('  Ёжик спрашивает?  ')).toBe('ежик спрашивает');
    expect(normalizeQuizPrompt('Ёлка?')).toBe(normalizeQuizPrompt('елка'));

    const whoTemplates = QUIZ_QUESTION_BANK.filter((question) => question.category === 'who');
    const allowed = whoTemplates.slice(15);
    const excluded = new Set(
      whoTemplates.slice(0, 15).map((question) => normalizeQuizPrompt(question.prompt)),
    );
    const picked = pickFreshQuizTemplates({
      count: 5,
      category: 'who',
      usedPrompts: new Set(),
      excludePrompts: excluded,
      rng: () => 0.42,
    });

    expect(picked).toHaveLength(5);
    for (const question of allowed) {
      expect(picked.some((pickedQuestion) => pickedQuestion.id === question.id)).toBe(true);
    }
    expect(
      picked.filter((question) => excluded.has(normalizeQuizPrompt(question.prompt))),
    ).toHaveLength(2);
  });

  it('hard Gomoku bot takes an immediate win over blocking opponent 5-in-a-row, and pluralizeRu handles RU forms', () => {
    const board = createEmptyGomokuBoard(11);
    // Human (1) has 4 in a row near center (row 5, cols 3..6)
    for (let x = 3; x <= 6; x += 1) board[5]![x] = 1;
    // Bot (2) also has 4 in a row on edge (row 0, cols 0..3) — lower center bonus than human!
    for (let x = 0; x <= 3; x += 1) board[0]![x] = 2;

    const move = chooseGomokuBotMove(board, 2, 'hard', createSeededRng(3));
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

  it('validates quiz schemas: blank title -> undefined, no duplicate options/prompts, no sync wager (G-021)', () => {
    const baseQuestions = [
      { prompt: 'Вопрос один?', options: ['Да', 'Нет'], correctIndex: 0 },
      { prompt: 'Вопрос два?', options: ['Утро', 'Вечер'], correctIndex: 1 },
      { prompt: 'Вопрос три?', options: ['Кофе', 'Чай'], correctIndex: 0 },
    ];

    const parsedBlank = createQuizMatchSchema.parse({
      mode: 'classic',
      title: '   ',
      questions: baseQuestions,
    });
    expect(parsedBlank.title).toBeUndefined();

    const parsedRematchBlank = rematchQuizMatchSchema.parse({
      title: '',
      questions: baseQuestions,
    });
    expect(parsedRematchBlank.title).toBeUndefined();

    expect(
      createQuizMatchSchema.safeParse({
        mode: 'sync',
        wager: 'Кофе в постель',
        questions: baseQuestions,
      }).success,
    ).toBe(false);

    expect(
      createQuizMatchSchema.safeParse({
        mode: 'sync',
        wager: '',
        questions: baseQuestions,
      }).success,
    ).toBe(true);

    expect(
      createQuizMatchSchema.safeParse({
        questions: [
          { prompt: 'Вопрос один?', options: ['Да', ' да '], correctIndex: 0 },
          baseQuestions[1],
          baseQuestions[2],
        ],
      }).success,
    ).toBe(false);

    expect(
      createQuizMatchSchema.safeParse({
        questions: [
          baseQuestions[0],
          { prompt: '  ВОПРОС  ОДИН? ', options: ['А', 'Б'], correctIndex: 0 },
          baseQuestions[2],
        ],
      }).success,
    ).toBe(false);

    expect(
      createQuizCustomQuestionSchema.safeParse({
        prompt: 'Любимый цвет?',
        options: ['Синий', 'синий'],
      }).success,
    ).toBe(false);
  });
});
