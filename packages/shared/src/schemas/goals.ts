import { z } from 'zod';
import { positiveKopecksSchema } from './accounts.js';
import { isoDateSchema } from './transactions.js';

const hexColorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Цвет должен быть в формате #RRGGBB');

export const createGoalSchema = z.object({
  title: z.string().trim().min(1, 'Введите название цели').max(80, 'Максимум 80 символов'),
  targetAmount: positiveKopecksSchema,
  deadline: isoDateSchema.nullable().optional(),
  icon: z.string().trim().min(1).max(32).default('Target'),
  color: hexColorSchema.default('#2563eb'),
});

export const updateGoalSchema = z
  .object({
    title: z.string().trim().min(1, 'Введите название цели').max(80).optional(),
    targetAmount: positiveKopecksSchema.optional(),
    deadline: isoDateSchema.nullable().optional(),
    icon: z.string().trim().min(1).max(32).optional(),
    color: hexColorSchema.optional(),
    isArchived: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'Нет полей для обновления' });

export const createGoalContributionSchema = z.object({
  kind: z.enum(['deposit', 'withdraw']).default('deposit'),
  amount: positiveKopecksSchema,
  date: isoDateSchema,
  note: z.string().trim().max(160, 'Максимум 160 символов').default(''),
});

export type CreateGoalInput = z.infer<typeof createGoalSchema>;
export type UpdateGoalInput = z.infer<typeof updateGoalSchema>;
export type CreateGoalContributionInput = z.infer<typeof createGoalContributionSchema>;

export interface GoalContributionDto {
  id: string;
  goalId: string;
  userId: string;
  userName: string;
  userAvatarColor: string;
  /** Signed integer kopecks: >0 for deposit, <0 for withdrawal */
  amount: number;
  date: string;
  note: string;
  createdAt: number;
}

export interface GoalDto {
  id: string;
  title: string;
  targetAmount: number;
  currentAmount: number;
  remainingAmount: number;
  percentComplete: number;
  isCompleted: boolean;
  deadline: string | null;
  icon: string;
  color: string;
  isArchived: boolean;
  createdBy: string;
  createdAt: number;
  updatedAt: number;
  contributionsCount: number;
  contributions: GoalContributionDto[];
}
