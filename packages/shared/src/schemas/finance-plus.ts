import { z } from 'zod';
import { positiveKopecksSchema } from './accounts.js';
import { monthStringSchema } from './budgets.js';
import {
  CHALLENGE_KINDS,
  PLANNED_PURCHASE_STATUSES,
  PLANNED_PURCHASE_VOTES,
  type ChallengeKind,
  type ChallengeStatus,
  type PlannedPurchaseStatus,
  type PlannedPurchaseVote,
} from './finance-plus-helpers.js';

export * from './finance-plus-helpers.js';

// --- Planned purchases ("Хочу купить") ---

export const createPlannedPurchaseSchema = z.object({
  title: z.string().trim().min(1, 'Введите название покупки').max(120, 'Максимум 120 символов'),
  amountKopecks: positiveKopecksSchema,
  note: z.string().trim().max(300, 'Максимум 300 символов').optional().default(''),
  categoryId: z.string().min(1).nullable().optional().default(null),
});

export type CreatePlannedPurchaseInput = z.infer<typeof createPlannedPurchaseSchema>;

export const updatePlannedPurchaseSchema = z.object({
  title: z.string().trim().min(1, 'Введите название покупки').max(120).optional(),
  amountKopecks: positiveKopecksSchema.optional(),
  note: z.string().trim().max(300).optional(),
  categoryId: z.string().min(1).nullable().optional(),
  status: z.enum(PLANNED_PURCHASE_STATUSES).optional(),
});

export type UpdatePlannedPurchaseInput = z.infer<typeof updatePlannedPurchaseSchema>;

export const votePlannedPurchaseSchema = z.object({
  vote: z.enum(PLANNED_PURCHASE_VOTES).nullable(),
});

export type VotePlannedPurchaseInput = z.infer<typeof votePlannedPurchaseSchema>;

export interface PlannedPurchaseDto {
  id: string;
  title: string;
  amountKopecks: number;
  note: string;
  categoryId: string | null;
  categoryName: string | null;
  categoryIcon: string | null;
  categoryColor: string | null;
  status: PlannedPurchaseStatus;
  proposedById: string;
  proposedByName: string;
  myVote: PlannedPurchaseVote | null;
  partnerVote: PlannedPurchaseVote | null;
  partnerName: string | null;
  /** True when both partners voted 'yes' */
  isApprovedByBoth: boolean;
  createdAt: number;
  updatedAt: number;
}

// --- Monthly challenges ("Челленджи месяца") ---

export const createMonthlyChallengeSchema = z
  .object({
    month: monthStringSchema,
    title: z.string().trim().min(1, 'Введите название челленджа').max(100, 'Максимум 100 символов'),
    kind: z.enum(CHALLENGE_KINDS),
    categoryId: z.string().min(1).nullable().optional().default(null),
    targetAmount: positiveKopecksSchema,
  })
  .refine((data) => data.kind !== 'category_limit' || Boolean(data.categoryId), {
    message: 'Для лимита по категории выберите категорию расходов',
    path: ['categoryId'],
  });

export type CreateMonthlyChallengeInput = z.infer<typeof createMonthlyChallengeSchema>;

export const updateMonthlyChallengeSchema = z.object({
  title: z.string().trim().min(1, 'Введите название челленджа').max(100).optional(),
  targetAmount: positiveKopecksSchema.optional(),
  categoryId: z.string().min(1).nullable().optional(),
});

export type UpdateMonthlyChallengeInput = z.infer<typeof updateMonthlyChallengeSchema>;

export const listChallengesQuerySchema = z.object({
  month: monthStringSchema.optional(),
});

export interface MonthlyChallengeDto {
  id: string;
  month: string;
  title: string;
  kind: ChallengeKind;
  categoryId: string | null;
  categoryName: string | null;
  categoryIcon: string | null;
  categoryColor: string | null;
  targetAmount: number;
  actualAmount: number;
  remainingAmount: number;
  percent: number;
  status: ChallengeStatus;
  paceHint: string;
  createdById: string;
  createdAt: number;
  updatedAt: number;
}

export interface MonthlyChallengesResponse {
  month: string;
  items: MonthlyChallengeDto[];
}
