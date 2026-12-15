import { z } from 'zod';

export const accountTypeSchema = z.enum(['cash', 'card', 'savings', 'other']);
export type AccountType = z.infer<typeof accountTypeSchema>;

export const kopecksIntSchema = z
  .number()
  .int('Сумма должна быть целым числом в копейках')
  .min(-999_999_999_999)
  .max(999_999_999_999);

export const positiveKopecksSchema = z
  .number()
  .int('Сумма должна быть целым числом в копейках')
  .positive('Сумма должна быть больше 0')
  .max(999_999_999_999);

export const createAccountSchema = z.object({
  name: z.string().trim().min(1, 'Введите название счёта').max(50),
  type: accountTypeSchema.default('card'),
  initialBalance: kopecksIntSchema.default(0),
  isPersonal: z.boolean().default(false),
});

export type CreateAccountInput = z.infer<typeof createAccountSchema>;

export const updateAccountSchema = z.object({
  name: z.string().trim().min(1, 'Введите название счёта').max(50).optional(),
  type: accountTypeSchema.optional(),
  isArchived: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(10000).optional(),
});

export type UpdateAccountInput = z.infer<typeof updateAccountSchema>;

export interface AccountDto {
  id: string;
  name: string;
  type: AccountType;
  balance: number; // integer kopecks
  isPersonal: boolean;
  ownerId: string;
  isArchived: boolean;
  sortOrder: number;
  createdAt: number;
  updatedAt: number;
}
