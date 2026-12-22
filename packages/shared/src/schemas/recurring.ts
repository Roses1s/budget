import { z } from 'zod';
import { isoDateSchema } from './transactions.js';

export const recurringTypeSchema = z.enum(['expense', 'income']);
export type RecurringType = z.infer<typeof recurringTypeSchema>;

export const createRecurringPaymentSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'Введите название платежа')
    .max(80, 'Название не длиннее 80 символов'),
  type: recurringTypeSchema.default('expense'),
  amount: z
    .number()
    .int('Сумма должна быть в копейках')
    .positive('Сумма должна быть больше 0')
    .max(100_000_000_000, 'Слишком большая сумма'),
  accountId: z.string().min(1, 'Выберите счёт'),
  categoryId: z.string().min(1, 'Выберите категорию'),
  dayOfMonth: z
    .number()
    .int('День месяца должен быть целым числом')
    .min(1, 'День от 1 до 31')
    .max(31, 'День от 1 до 31'),
  nextDueDate: isoDateSchema.optional(),
  comment: z.string().trim().max(200, 'Заметка не длиннее 200 символов').optional().default(''),
  remindBeforeDays: z.number().int().min(0).max(7).optional().default(1),
  isActive: z.boolean().optional().default(true),
});

export type CreateRecurringPaymentInput = z.infer<typeof createRecurringPaymentSchema>;

export const updateRecurringPaymentSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, 'Введите название платежа')
      .max(80, 'Название не длиннее 80 символов')
      .optional(),
    type: recurringTypeSchema.optional(),
    amount: z
      .number()
      .int('Сумма должна быть в копейках')
      .positive('Сумма должна быть больше 0')
      .max(100_000_000_000, 'Слишком большая сумма')
      .optional(),
    accountId: z.string().min(1).optional(),
    categoryId: z.string().min(1).optional(),
    dayOfMonth: z.number().int().min(1).max(31).optional(),
    nextDueDate: isoDateSchema.optional(),
    comment: z.string().trim().max(200).optional(),
    remindBeforeDays: z.number().int().min(0).max(7).optional(),
    isActive: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'Не переданы поля для обновления' });

export type UpdateRecurringPaymentInput = z.infer<typeof updateRecurringPaymentSchema>;

export const payRecurringPaymentSchema = z.object({
  amount: z
    .number()
    .int('Сумма должна быть в копейках')
    .positive('Сумма должна быть больше 0')
    .max(100_000_000_000, 'Слишком большая сумма')
    .optional(),
  date: isoDateSchema.optional(),
  comment: z.string().trim().max(200).optional(),
  /** Optional optimistic-lock guard against double-taps or stale UI across devices. */
  expectedNextDueDate: isoDateSchema.optional(),
});

export type PayRecurringPaymentInput = z.infer<typeof payRecurringPaymentSchema>;

export interface RecurringPaymentDto {
  id: string;
  title: string;
  type: RecurringType;
  amount: number; // kopecks
  accountId: string;
  accountName: string;
  accountIsPersonal: boolean;
  categoryId: string;
  categoryName: string;
  categoryIcon: string;
  categoryColor: string;
  dayOfMonth: number;
  nextDueDate: string; // YYYY-MM-DD
  daysUntilDue: number; // negative = overdue, 0 = today
  comment: string;
  remindBeforeDays: number;
  isActive: boolean;
  lastPaidAt: number | null;
  createdBy: string;
  createdByName: string;
  createdAt: number;
  updatedAt: number;
}

export interface RecurringListResponse {
  items: RecurringPaymentDto[];
  dueSoon: RecurringPaymentDto[]; // active & daysUntilDue <= 5
  monthlyExpenseTotal: number; // sum of active monthly expenses (kopecks)
  monthlyIncomeTotal: number; // sum of active monthly incomes (kopecks)
}

export interface QuickTransactionTemplateDto {
  id: string;
  type: 'expense' | 'income';
  accountId: string;
  accountName: string;
  categoryId: string;
  categoryName: string;
  categoryIcon: string;
  categoryColor: string;
  comment: string;
  lastAmount: number; // kopecks
  usageCount: number;
}

export * from './recurring-helpers.js';
