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

export const pinCodeSchema = z
  .string()
  .regex(/^\d{4}$/, 'Код-пароль должен состоять ровно из 4 цифр');

export const setPinSchema = z.object({
  pin: pinCodeSchema,
  currentPassword: z.string().min(1, 'Введите текущий пароль').max(128),
});

export type SetPinInput = z.infer<typeof setPinSchema>;

export const removePinSchema = z.object({
  currentPassword: z.string().min(1, 'Введите текущий пароль').max(128),
});

export type RemovePinInput = z.infer<typeof removePinSchema>;

export const verifyPinSchema = z.object({
  pin: pinCodeSchema,
});

export type VerifyPinInput = z.infer<typeof verifyPinSchema>;

export const renamePasskeySchema = z.object({
  deviceName: z.string().trim().min(1, 'Введите название устройства').max(60),
});

export type RenamePasskeyInput = z.infer<typeof renamePasskeySchema>;

export const registerPasskeyOptionsSchema = z.object({
  currentPassword: z.string().min(1, 'Введите текущий пароль').max(128),
});

export type RegisterPasskeyOptionsInput = z.infer<typeof registerPasskeyOptionsSchema>;

export const appLockTimeoutSchema = z.enum(['off', 'immediate', '1m', '5m']);
export type AppLockTimeout = z.infer<typeof appLockTimeoutSchema>;

export interface PasskeyDto {
  id: string;
  deviceName: string;
  deviceType: string;
  backedUp: boolean;
  createdAt: number;
  lastUsedAt: number;
}

export interface PasskeysResponse {
  passkeys: PasskeyDto[];
}

export interface VerifyPinResponse {
  ok: true;
}

export interface UserDto {
  id: string;
  email: string;
  name: string;
  avatarColor: string;
  theme: z.infer<typeof themePreferenceSchema>;
  hapticsEnabled: boolean;
  hasPin: boolean;
  passkeyCount: number;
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
