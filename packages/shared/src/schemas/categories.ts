import { z } from 'zod';
import { hexColorSchema } from './auth.js';

export const categoryTypeSchema = z.enum(['expense', 'income']);
export type CategoryType = z.infer<typeof categoryTypeSchema>;

export const createCategorySchema = z.object({
  name: z.string().trim().min(1, 'Введите название категории').max(40),
  type: categoryTypeSchema,
  icon: z.string().trim().min(1).max(40).default('Tag'),
  color: hexColorSchema.default('#2563eb'),
});

export type CreateCategoryInput = z.infer<typeof createCategorySchema>;

export const updateCategorySchema = z.object({
  name: z.string().trim().min(1, 'Введите название категории').max(40).optional(),
  icon: z.string().trim().min(1).max(40).optional(),
  color: hexColorSchema.optional(),
  isArchived: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(10000).optional(),
});

export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;

export interface CategoryDto {
  id: string;
  name: string;
  type: CategoryType;
  icon: string;
  color: string;
  isSystem: boolean;
  isArchived: boolean;
  sortOrder: number;
  createdAt: number;
}
