import { z } from 'zod';
import { positiveKopecksSchema } from './accounts.js';
import { monthStringSchema } from './budgets.js';

// --- Planned purchases ("Хочу купить") ---

export const PLANNED_PURCHASE_STATUSES = ['discussing', 'approved', 'bought', 'declined'] as const;
export type PlannedPurchaseStatus = (typeof PLANNED_PURCHASE_STATUSES)[number];

export const PLANNED_PURCHASE_VOTES = ['yes', 'think'] as const;
export type PlannedPurchaseVote = (typeof PLANNED_PURCHASE_VOTES)[number];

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

export const CHALLENGE_KINDS = ['category_limit', 'total_expense_limit', 'savings_target'] as const;
export type ChallengeKind = (typeof CHALLENGE_KINDS)[number];

export type ChallengeStatus = 'ok' | 'warning' | 'over' | 'achieved';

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

export interface ChallengeProgressResult {
  percent: number;
  remainingAmount: number;
  status: ChallengeStatus;
  paceHint: string;
}

export function computeChallengeProgress(
  kind: ChallengeKind,
  targetAmount: number,
  actualAmount: number,
  monthIso: string,
  todayIso: string,
): ChallengeProgressResult {
  const safeTarget = Math.max(1, targetAmount);
  const safeActual = Math.max(0, actualAmount);
  const percent = Math.round((safeActual / safeTarget) * 100);
  const todayMonth = todayIso.slice(0, 7);
  const isPastMonth = monthIso < todayMonth;
  const isCurrentMonth = monthIso === todayMonth;

  let monthElapsedRatio = 1;
  if (isCurrentMonth) {
    const [y, m, d] = todayIso.split('-').map(Number);
    const daysInMonth = y && m ? new Date(Date.UTC(y, m, 0)).getUTCDate() : 30;
    monthElapsedRatio = Math.min(1, Math.max(0.05, (d ?? 1) / daysInMonth));
  } else if (!isPastMonth) {
    monthElapsedRatio = 0;
  }

  if (kind === 'savings_target') {
    const remainingAmount = Math.max(0, safeTarget - safeActual);
    if (safeActual >= safeTarget) {
      return {
        percent,
        remainingAmount: 0,
        status: 'achieved',
        paceHint: 'Цель выполнена!',
      };
    }
    if (isPastMonth) {
      return {
        percent,
        remainingAmount,
        status: 'over',
        paceHint: 'Месяц завершён, цель не достигнута',
      };
    }
    const expectedRatio = monthElapsedRatio;
    const actualRatio = safeActual / safeTarget;
    const onPace = !isCurrentMonth || actualRatio >= expectedRatio * 0.85;
    return {
      percent,
      remainingAmount,
      status: onPace ? 'ok' : 'warning',
      paceHint: onPace ? 'Идём в графике' : 'Нужно ускорить накопление',
    };
  }

  // Limit challenges ('category_limit' | 'total_expense_limit')
  const remainingAmount = safeTarget - safeActual;
  if (safeActual > safeTarget) {
    return {
      percent,
      remainingAmount,
      status: 'over',
      paceHint: 'Лимит превышен',
    };
  }
  if (isPastMonth) {
    return {
      percent,
      remainingAmount,
      status: 'achieved',
      paceHint: 'Челлендж выполнен!',
    };
  }
  if (percent >= 80) {
    return {
      percent,
      remainingAmount,
      status: 'warning',
      paceHint: 'Почти у лимита — осторожнее',
    };
  }
  const actualRatio = safeActual / safeTarget;
  const aheadOfPace = isCurrentMonth && actualRatio > monthElapsedRatio + 0.2;
  return {
    percent,
    remainingAmount,
    status: aheadOfPace ? 'warning' : 'ok',
    paceHint: aheadOfPace ? 'Траты идут быстрее графика месяца' : 'Отличный темп, в графике',
  };
}

export const CHALLENGE_PRESETS: readonly {
  title: string;
  kind: ChallengeKind;
  categoryHint?: string;
  targetRubles: number;
}[] = [
  {
    title: 'Кофе и кафе без фанатизма',
    kind: 'category_limit',
    categoryHint: 'кафе',
    targetRubles: 4000,
  },
  {
    title: 'Экономный месяц на продуктах',
    kind: 'category_limit',
    categoryHint: 'продукт',
    targetRubles: 25000,
  },
  {
    title: 'Удержать общие расходы',
    kind: 'total_expense_limit',
    targetRubles: 80000,
  },
  {
    title: 'Отложить за месяц вдвоём',
    kind: 'savings_target',
    targetRubles: 20000,
  },
];
