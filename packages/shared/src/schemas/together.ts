import { z } from 'zod';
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
}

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
