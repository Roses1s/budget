import { z } from 'zod';
import { themePreferenceSchema } from '../theme.js';

export const hexColorSchema = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, 'Цвет должен быть в формате #RRGGBB');

export const loginSchema = z.object({
  email: z.string().trim().email('Введите корректный email').max(120),
  password: z.string().min(1, 'Введите пароль').max(128),
});

export type LoginInput = z.infer<typeof loginSchema>;

export const updateProfileSchema = z.object({
  name: z.string().trim().min(1, 'Имя не может быть пустым').max(40).optional(),
  avatarColor: hexColorSchema.optional(),
  theme: themePreferenceSchema.optional(),
  hapticsEnabled: z.boolean().optional(),
});

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Введите текущий пароль').max(128),
  newPassword: z
    .string()
    .min(8, 'Новый пароль должен содержать минимум 8 символов')
    .max(128, 'Пароль слишком длинный'),
});

export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

export const changeEmailSchema = z.object({
  newEmail: z.string().trim().email('Введите корректный email').max(120),
  currentPassword: z.string().min(1, 'Введите текущий пароль').max(128),
});

export type ChangeEmailInput = z.infer<typeof changeEmailSchema>;

export interface UserDto {
  id: string;
  email: string;
  name: string;
  avatarColor: string;
  theme: z.infer<typeof themePreferenceSchema>;
  hapticsEnabled: boolean;
}

export interface PartnerDto {
  id: string;
  name: string;
  avatarColor: string;
}

export interface MeResponse {
  user: UserDto;
  partner: PartnerDto | null;
}

export interface SessionDto {
  id: string;
  userAgent: string;
  createdAt: number;
  lastSeenAt: number;
  expiresAt: number;
  isCurrent: boolean;
}

export interface SessionsResponse {
  sessions: SessionDto[];
}
