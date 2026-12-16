import { z } from 'zod';
import { positiveKopecksSchema } from './accounts.js';
import { isoDateSchema } from './transactions.js';

export const IMPORTANT_DATE_KINDS = ['since', 'countdown'] as const;
export type ImportantDateKind = (typeof IMPORTANT_DATE_KINDS)[number];

export const IMPORTANT_DATE_ICONS = [
  'Heart',
  'Cake',
  'Plane',
  'Sparkles',
  'Calendar',
  'Gift',
  'Star',
  'Home',
] as const;
export type ImportantDateIcon = (typeof IMPORTANT_DATE_ICONS)[number];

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

export const IDEA_CATEGORIES = ['date', 'movie', 'place', 'weekend'] as const;
export type IdeaCategory = (typeof IDEA_CATEGORIES)[number];

export const IDEA_PLACE_TYPES = ['home', 'city', 'nature'] as const;
export type IdeaPlaceType = (typeof IDEA_PLACE_TYPES)[number];

export const IDEA_BUDGET_TIERS = ['free', 'budget', 'special'] as const;
export type IdeaBudgetTier = (typeof IDEA_BUDGET_TIERS)[number];

export const IDEA_VOTES = ['want', 'later'] as const;
export type IdeaVoteValue = (typeof IDEA_VOTES)[number];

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

export const COUPON_ICONS = [
  'Gift',
  'Heart',
  'Coffee',
  'Sparkles',
  'Film',
  'Utensils',
  'Sun',
  'Ticket',
] as const;
export type CouponIcon = (typeof COUPON_ICONS)[number];

export const COUPON_STATUSES = ['active', 'redeemed', 'fulfilled'] as const;
export type CouponStatus = (typeof COUPON_STATUSES)[number];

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

export const COUPON_PRESETS: readonly {
  title: string;
  description: string;
  icon: CouponIcon;
}[] = [
  {
    title: 'Массаж 20 минут',
    description: 'В любой вечер без отговорок',
    icon: 'Sparkles',
  },
  {
    title: 'Завтрак в постель',
    description: 'Кофе, тосты и полная забота с утра',
    icon: 'Coffee',
  },
  {
    title: 'Выбор фильма без споров',
    description: 'Смотрим то, что выберешь ты',
    icon: 'Film',
  },
  {
    title: 'Ужин и посуда на мне',
    description: 'Сегодня ты отдыхаешь, кухня полностью моя',
    icon: 'Utensils',
  },
  {
    title: 'Свидание-сюрприз',
    description: 'Полностью придумываю и организую наш вечер',
    icon: 'Heart',
  },
  {
    title: 'Выходной по твоему плану',
    description: 'День так, как захочешь ты',
    icon: 'Sun',
  },
];

export interface ImportantDateMetrics {
  /** For 'since': days elapsed (>=0). For 'countdown': days until next occurrence (can be negative if past non-repeating). */
  daysDelta: number;
  /** True when the event / anniversary falls on todayIso */
  isToday: boolean;
  /** For 'since': full years completed */
  completedYears: number;
  /** For 'since': days until next annual anniversary (0 if today) */
  nextAnniversaryInDays: number | null;
  /** Effective next target date (YYYY-MM-DD) for repeating countdowns or anniversaries */
  nextDateIso: string;
}

const MS_PER_DAY = 86_400_000;

function parseIsoUtc(iso: string): { year: number; month: number; day: number; ms: number } {
  const [yStr, mStr, dStr] = iso.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  const day = Number(dStr);
  return { year, month, day, ms: Date.UTC(year, month - 1, day) };
}

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function clampDayForYear(year: number, month: number, day: number): number {
  if (month === 2 && day === 29 && !isLeapYear(year)) {
    return 28;
  }
  return day;
}

function formatIsoUtc(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Pure date metrics helper shared across web & tests.
 * Uses UTC midnight math on YYYY-MM-DD strings so timezone/DST never shifts day counts.
 */
export function computeImportantDateMetrics(
  dateIso: string,
  kind: ImportantDateKind,
  repeatYearly: boolean,
  todayIso: string,
): ImportantDateMetrics {
  const target = parseIsoUtc(dateIso);
  const today = parseIsoUtc(todayIso);

  if (kind === 'since') {
    const daysElapsed = Math.max(0, Math.round((today.ms - target.ms) / MS_PER_DAY));

    let completedYears = today.year - target.year;
    const thisYearDay = clampDayForYear(today.year, target.month, target.day);
    const thisYearAnnivMs = Date.UTC(today.year, target.month - 1, thisYearDay);
    if (today.ms < thisYearAnnivMs) {
      completedYears -= 1;
    }
    completedYears = Math.max(0, completedYears);

    let nextYear = today.year;
    let nextDay = thisYearDay;
    let nextMs = thisYearAnnivMs;
    if (today.ms > thisYearAnnivMs) {
      nextYear = today.year + 1;
      nextDay = clampDayForYear(nextYear, target.month, target.day);
      nextMs = Date.UTC(nextYear, target.month - 1, nextDay);
    }

    const nextAnniversaryInDays = Math.max(0, Math.round((nextMs - today.ms) / MS_PER_DAY));
    const isToday = nextAnniversaryInDays === 0 && today.ms >= target.ms;

    return {
      daysDelta: daysElapsed,
      isToday,
      completedYears,
      nextAnniversaryInDays,
      nextDateIso: formatIsoUtc(nextYear, target.month, nextDay),
    };
  }

  // countdown
  if (repeatYearly) {
    const thisYearDay = clampDayForYear(today.year, target.month, target.day);
    let nextYear = today.year;
    let nextDay = thisYearDay;
    let nextMs = Date.UTC(today.year, target.month - 1, thisYearDay);

    if (nextMs < today.ms) {
      nextYear = today.year + 1;
      nextDay = clampDayForYear(nextYear, target.month, target.day);
      nextMs = Date.UTC(nextYear, target.month - 1, nextDay);
    }

    const daysUntil = Math.round((nextMs - today.ms) / MS_PER_DAY);
    return {
      daysDelta: daysUntil,
      isToday: daysUntil === 0,
      completedYears: 0,
      nextAnniversaryInDays: null,
      nextDateIso: formatIsoUtc(nextYear, target.month, nextDay),
    };
  }

  const diffDays = Math.round((target.ms - today.ms) / MS_PER_DAY);
  return {
    daysDelta: diffDays,
    isToday: diffDays === 0,
    completedYears: 0,
    nextAnniversaryInDays: null,
    nextDateIso: dateIso,
  };
}

/** Russian plural helper for days: 1 день, 2 дня, 5 дней */
export function pluralizeRuDays(count: number): string {
  const abs = Math.abs(Math.trunc(count));
  const mod100 = abs % 100;
  const mod10 = abs % 10;
  if (mod100 >= 11 && mod100 <= 14) return 'дней';
  if (mod10 === 1) return 'день';
  if (mod10 >= 2 && mod10 <= 4) return 'дня';
  return 'дней';
}

/** Russian plural helper for years: 1 год, 2 года, 5 лет */
export function pluralizeRuYears(count: number): string {
  const abs = Math.abs(Math.trunc(count));
  const mod100 = abs % 100;
  const mod10 = abs % 10;
  if (mod100 >= 11 && mod100 <= 14) return 'лет';
  if (mod10 === 1) return 'год';
  if (mod10 >= 2 && mod10 <= 4) return 'года';
  return 'лет';
}
