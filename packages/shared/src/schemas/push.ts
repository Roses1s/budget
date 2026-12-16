import { z } from 'zod';

export type PushCategory =
  'games' | 'notesAndCoupons' | 'sharedTransactions' | 'approvals' | 'shopping';

export const pushPreferencesSchema = z.object({
  games: z.boolean(),
  notesAndCoupons: z.boolean(),
  sharedTransactions: z.boolean(),
  approvals: z.boolean(),
  shopping: z.boolean(),
});

export type PushPreferences = z.infer<typeof pushPreferencesSchema>;

export const DEFAULT_PUSH_PREFERENCES: PushPreferences = {
  games: true,
  notesAndCoupons: true,
  sharedTransactions: true,
  approvals: true,
  shopping: false,
};

export const updatePushPreferencesSchema = pushPreferencesSchema
  .partial()
  .refine((val) => Object.keys(val).length > 0, {
    message: 'Нужно указать хотя бы одну настройку',
  });

export type UpdatePushPreferencesInput = z.infer<typeof updatePushPreferencesSchema>;

export const pushSubscriptionInputSchema = z.object({
  endpoint: z.string().trim().url('Некорректный URL подписки').max(2048),
  keys: z.object({
    p256dh: z.string().trim().min(16).max(256),
    auth: z.string().trim().min(8).max(128),
  }),
  deviceLabel: z.string().trim().max(80).optional(),
});

export type PushSubscriptionInput = z.infer<typeof pushSubscriptionInputSchema>;

export const deletePushSubscriptionSchema = z
  .object({
    id: z.string().trim().min(1).max(100).optional(),
    endpoint: z.string().trim().url().max(2048).optional(),
  })
  .refine((val) => Boolean(val.id || val.endpoint), {
    message: 'Укажите id или endpoint подписки',
  });

export type DeletePushSubscriptionInput = z.infer<typeof deletePushSubscriptionSchema>;

export interface PushSubscriptionDto {
  id: string;
  endpoint: string;
  deviceLabel: string;
  isCurrentSession: boolean;
  createdAt: number;
  lastUsedAt: number;
}

export interface PushStateResponse {
  configured: boolean;
  vapidPublicKey: string | null;
  preferences: PushPreferences;
  subscriptions: PushSubscriptionDto[];
}

export interface PushTestResponse {
  sent: number;
  failed: number;
}
