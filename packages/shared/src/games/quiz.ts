/**
 * Схемы, подсчёт совпадений и банк из 72 вопросов (4 категории) для «Викторины о нас».
 * Поддерживает два режима: классический (`classic` — вопросы о себе)
 * и кооперативный слепой блиц (`sync` — «Насколько мы совпадаем», с автоподстановкой `{p1}`/`{p2}`).
 */
import { z } from 'zod';
import { gameWagerFieldSchema, type GameReactionDto } from './overview.js';
import {
  normalizeQuizPrompt,
  QUIZ_CATEGORIES,
  QUIZ_MAX_QUESTIONS,
  QUIZ_MIN_QUESTIONS,
  QUIZ_MODES,
  type QuizCategory,
  type QuizMode,
  type QuizStatus,
} from './quiz-helpers.js';

export * from './quiz-helpers.js';

export const quizModeSchema = z.enum(QUIZ_MODES);
export const quizCategorySchema = z.enum(QUIZ_CATEGORIES);

function hasUniqueNormalizedValues(values: readonly string[]): boolean {
  const seen = new Set<string>();
  for (const value of values) {
    const normalized = normalizeQuizPrompt(value);
    if (seen.has(normalized)) return false;
    seen.add(normalized);
  }
  return true;
}

const optionalQuizTitleSchema = z
  .string()
  .trim()
  .max(60, 'До 60 символов')
  .optional()
  .transform((value) => (value && value.length > 0 ? value : undefined));

export const quizQuestionInputSchema = z
  .object({
    prompt: z.string().trim().min(3, 'Минимум 3 символа').max(140, 'До 140 символов'),
    options: z
      .array(z.string().trim().min(1, 'Заполните вариант').max(70, 'До 70 символов'))
      .min(2)
      .max(4)
      .refine(hasUniqueNormalizedValues, {
        message: 'Варианты ответа не должны повторяться',
      }),
    correctIndex: z.number().int().min(0).max(3),
  })
  .refine((q) => q.correctIndex < q.options.length, {
    message: 'Выберите вариант ответа',
    path: ['correctIndex'],
  });

export const createQuizMatchSchema = z
  .object({
    mode: quizModeSchema.optional().default('classic'),
    title: optionalQuizTitleSchema,
    wager: gameWagerFieldSchema,
    questions: z
      .array(quizQuestionInputSchema)
      .min(QUIZ_MIN_QUESTIONS, `Минимум ${QUIZ_MIN_QUESTIONS} вопроса`)
      .max(QUIZ_MAX_QUESTIONS, `Максимум ${QUIZ_MAX_QUESTIONS} вопросов`)
      .refine((qs) => hasUniqueNormalizedValues(qs.map((q) => q.prompt)), {
        message: 'Вопросы в одном раунде не должны повторяться',
      }),
  })
  .refine((data) => data.mode !== 'sync' || !data.wager, {
    message: 'В режиме блиц-совпадения желание на кону недоступно',
    path: ['wager'],
  });

export const submitQuizAnswersSchema = z.object({
  answers: z.array(z.number().int().min(0).max(3)).min(QUIZ_MIN_QUESTIONS).max(QUIZ_MAX_QUESTIONS),
});

export const createQuizCustomQuestionSchema = z.object({
  category: quizCategorySchema.optional().default('everyday'),
  prompt: z.string().trim().min(3, 'Минимум 3 символа').max(140, 'До 140 символов'),
  options: z
    .array(z.string().trim().min(1, 'Заполните вариант').max(70, 'До 70 символов'))
    .min(2)
    .max(4)
    .refine(hasUniqueNormalizedValues, {
      message: 'Варианты ответа не должны повторяться',
    }),
});

export const rematchQuizMatchSchema = z.object({
  mode: quizModeSchema.optional(),
  title: optionalQuizTitleSchema,
  questions: z
    .array(quizQuestionInputSchema)
    .min(QUIZ_MIN_QUESTIONS, `Минимум ${QUIZ_MIN_QUESTIONS} вопроса`)
    .max(QUIZ_MAX_QUESTIONS, `Максимум ${QUIZ_MAX_QUESTIONS} вопросов`)
    .refine((qs) => hasUniqueNormalizedValues(qs.map((q) => q.prompt)), {
      message: 'Вопросы в одном раунде не должны повторяться',
    }),
});

export interface QuizQuestionDto {
  prompt: string;
  options: string[];
  /** Hidden (null) from partner until match is finished — zero spoilers! In sync mode = author's own answer. */
  correctIndex: number | null;
  partnerAnswerIndex: number | null;
}

export interface QuizMatchDto {
  id: string;
  mode: QuizMode;
  title: string;
  status: QuizStatus;
  role: 'author' | 'guesser';
  authorName: string | null;
  guesserName: string | null;
  questions: QuizQuestionDto[];
  canSubmit: boolean;
  correctCount: number | null;
  totalCount: number;
  percent: number | null;
  verdict: string | null;
  winnerId: string | null;
  wager: string | null;
  wagerCouponId: string | null;
  rematchMatchId: string | null;
  lastReaction: GameReactionDto | null;
  createdAt: number;
  updatedAt: number;
  finishedAt: number | null;
}

export interface QuizCustomQuestionDto {
  id: string;
  authorId: string;
  authorName: string | null;
  category: QuizCategory;
  prompt: string;
  options: string[];
  createdAt: number;
}

export interface QuizCustomQuestionsResponse {
  items: QuizCustomQuestionDto[];
}

export interface QuizListResponse {
  activeMatches: QuizMatchDto[];
  recentMatches: QuizMatchDto[];
  pendingCount: number;
  usedPrompts: string[];
  stats: {
    completed: number;
    avgPercent: number;
    syncCompleted: number;
    syncAvgPercent: number;
  };
}

export type CreateQuizMatchInput = z.infer<typeof createQuizMatchSchema>;
export type CreateQuizCustomQuestionInput = z.infer<typeof createQuizCustomQuestionSchema>;
export type RematchQuizMatchInput = z.infer<typeof rematchQuizMatchSchema>;
