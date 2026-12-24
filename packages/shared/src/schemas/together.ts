import { z } from 'zod';
import { positiveKopecksSchema } from './accounts.js';
import { isoDateSchema } from './transactions.js';
import {
  COUPON_ICONS,
  IDEA_BUDGET_TIERS,
  IDEA_CATEGORIES,
  IDEA_PLACE_TYPES,
  IDEA_VOTES,
  IMPORTANT_DATE_ICONS,
  IMPORTANT_DATE_KINDS,
  type CouponIcon,
  type CouponStatus,
  type IdeaBudgetTier,
  type IdeaCategory,
  type IdeaPlaceType,
  type IdeaVoteValue,
  type ImportantDateIcon,
  type ImportantDateKind,
} from './together-helpers.js';

export * from './together-helpers.js';

export const createFridgeNoteSchema = z.object({
  text: z.string().trim().min(1, 'Введите текст записки').max(300, 'Максимум 300 символов'),
});

export type CreateFridgeNoteInput = z.infer<typeof createFridgeNoteSchema>;

export const createShoppingItemSchema = z.object({
  title: z.string().trim().min(1, 'Введите название товара').max(120, 'Максимум 120 символов'),
  quantity: z.string().trim().max(40, 'Максимум 40 символов').optional().default(''),
});

export type CreateShoppingItemInput = z.infer<typeof createShoppingItemSchema>;

export const updateShoppingItemSchema = z.object({
  title: z.string().trim().min(1, 'Введите название товара').max(120).optional(),
  quantity: z.string().trim().max(40).optional(),
  isChecked: z.boolean().optional(),
});

export type UpdateShoppingItemInput = z.infer<typeof updateShoppingItemSchema>;

export const createImportantDateSchema = z.object({
  title: z.string().trim().min(1, 'Введите название даты').max(80, 'Максимум 80 символов'),
  date: isoDateSchema,
  kind: z.enum(IMPORTANT_DATE_KINDS).default('countdown'),
  repeatYearly: z.boolean().default(false),
  icon: z.enum(IMPORTANT_DATE_ICONS).default('Heart'),
});

export type CreateImportantDateInput = z.infer<typeof createImportantDateSchema>;

export const updateImportantDateSchema = z.object({
  title: z.string().trim().min(1, 'Введите название даты').max(80).optional(),
  date: isoDateSchema.optional(),
  kind: z.enum(IMPORTANT_DATE_KINDS).optional(),
  repeatYearly: z.boolean().optional(),
  icon: z.enum(IMPORTANT_DATE_ICONS).optional(),
});

export type UpdateImportantDateInput = z.infer<typeof updateImportantDateSchema>;

export interface FridgeNoteDto {
  id: string;
  text: string;
  authorId: string;
  authorName: string;
  authorColor: string;
  heartedById: string | null;
  heartedByName: string | null;
  heartedAt: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface ShoppingItemDto {
  id: string;
  title: string;
  quantity: string;
  isChecked: boolean;
  addedById: string;
  addedByName: string;
  checkedById: string | null;
  checkedByName: string | null;
  checkedAt: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface ImportantDateDto {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD
  kind: ImportantDateKind;
  repeatYearly: boolean;
  icon: ImportantDateIcon;
  createdById: string;
  createdAt: number;
  updatedAt: number;
}

export interface TogetherSummaryDto {
  currentNote: FridgeNoteDto | null;
  recentNotes: FridgeNoteDto[];
  shoppingItems: ShoppingItemDto[];
  dates: ImportantDateDto[];
  wishlistItems: WishlistItemDto[];
  ideas: IdeaItemDto[];
  coupons: CouponDto[];
}

// --- Wave 2: Wishlist (secret reservation), Ideas + Roulette, Wish Coupons ---

const safeHttpUrlSchema = z
  .string()
  .trim()
  .max(500, 'Ссылка слишком длинная')
  .refine(
    (val) => {
      if (val === '') return true;
      if (!/^https?:\/\/\S+$/i.test(val)) return false;
      return z.string().url().safeParse(val).success;
    },
    { message: 'Ссылка должна начинаться с http:// или https://' },
  );

export const createWishlistItemSchema = z.object({
  title: z.string().trim().min(1, 'Введите название желания').max(120, 'Максимум 120 символов'),
  priceKopecks: positiveKopecksSchema.nullable().optional().default(null),
  url: safeHttpUrlSchema.optional().default(''),
  note: z.string().trim().max(300, 'Максимум 300 символов').optional().default(''),
});

export type CreateWishlistItemInput = z.infer<typeof createWishlistItemSchema>;

export const updateWishlistItemSchema = z.object({
  title: z.string().trim().min(1, 'Введите название желания').max(120).optional(),
  priceKopecks: positiveKopecksSchema.nullable().optional(),
  url: safeHttpUrlSchema.optional(),
  note: z.string().trim().max(300).optional(),
  isReceived: z.boolean().optional(),
});

export type UpdateWishlistItemInput = z.infer<typeof updateWishlistItemSchema>;

export interface WishlistItemDto {
  id: string;
  ownerId: string;
  ownerName: string;
  title: string;
  priceKopecks: number | null;
  url: string;
  note: string;
  isReceived: boolean;
  /**
   * Zero-spoiler guarantee: ALWAYS false when viewer is the owner.
   * True only when viewer is the partner who reserved this gift.
   */
  reservedByMe: boolean;
  /** True only when viewer is NOT the owner and item is not yet received */
  canReserve: boolean;
  createdAt: number;
  updatedAt: number;
}

export const createIdeaItemSchema = z.object({
  category: z.enum(IDEA_CATEGORIES),
  title: z.string().trim().min(1, 'Введите название идеи').max(120, 'Максимум 120 символов'),
  note: z.string().trim().max(300, 'Максимум 300 символов').optional().default(''),
  placeType: z.enum(IDEA_PLACE_TYPES).nullable().optional().default(null),
  budgetTier: z.enum(IDEA_BUDGET_TIERS).nullable().optional().default(null),
});

export type CreateIdeaItemInput = z.infer<typeof createIdeaItemSchema>;

export const updateIdeaItemSchema = z.object({
  category: z.enum(IDEA_CATEGORIES).optional(),
  title: z.string().trim().min(1).max(120).optional(),
  note: z.string().trim().max(300).optional(),
  placeType: z.enum(IDEA_PLACE_TYPES).nullable().optional(),
  budgetTier: z.enum(IDEA_BUDGET_TIERS).nullable().optional(),
  isDone: z.boolean().optional(),
});

export type UpdateIdeaItemInput = z.infer<typeof updateIdeaItemSchema>;

export const voteIdeaSchema = z.object({
  vote: z.enum(IDEA_VOTES).nullable(),
});

export type VoteIdeaInput = z.infer<typeof voteIdeaSchema>;

export interface IdeaItemDto {
  id: string;
  category: IdeaCategory;
  title: string;
  note: string;
  placeType: IdeaPlaceType | null;
  budgetTier: IdeaBudgetTier | null;
  addedById: string;
  addedByName: string;
  isDone: boolean;
  doneAt: number | null;
  myVote: IdeaVoteValue | null;
  partnerVote: IdeaVoteValue | null;
  partnerName: string | null;
  /** True when both partners voted 'want' */
  isMatch: boolean;
  createdAt: number;
  updatedAt: number;
}

export const createCouponSchema = z.object({
  title: z.string().trim().min(1, 'Введите название купона').max(100, 'Максимум 100 символов'),
  description: z.string().trim().max(240, 'Максимум 240 символов').optional().default(''),
  icon: z.enum(COUPON_ICONS).default('Gift'),
});

export type CreateCouponInput = z.infer<typeof createCouponSchema>;

export interface CouponDto {
  id: string;
  title: string;
  description: string;
  icon: CouponIcon;
  fromUserId: string;
  fromUserName: string;
  toUserId: string;
  toUserName: string;
  status: CouponStatus;
  redeemedAt: number | null;
  fulfilledAt: number | null;
  createdAt: number;
  updatedAt: number;
}
