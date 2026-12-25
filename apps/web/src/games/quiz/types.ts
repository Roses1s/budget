import type { QuizCategory } from '@budget/shared';

export interface DraftQuestion {
  key: string;
  prompt: string;
  options: string[];
  correctIndex: number;
}

export type BuilderCategoryTab = QuizCategory | 'all' | 'custom';
