export interface MonthlyPaceForecast {
  month: string; // YYYY-MM
  daysInMonth: number;
  daysElapsed: number;
  daysRemaining: number; // inclusive of today (>= 1)
  spentKopecks: number;
  dailyAverageKopecks: number;
  projectedMonthSpentKopecks: number;
  budgetLimitKopecks: number;
  remainingBudgetKopecks: number;
  safeDailyBudgetKopecks: number | null; // null if budgetLimitKopecks === 0
  isOverBudget: boolean;
  projectedOverBudgetKopecks: number | null; // positive = projected overrun
}

export function daysInCalendarMonth(year: number, month1Based: number): number {
  return new Date(Date.UTC(year, month1Based, 0)).getUTCDate();
}

export function formatIsoDateUtc(year: number, month1Based: number, day: number): string {
  const y = String(year).padStart(4, '0');
  const m = String(month1Based).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function clampDayInMonth(year: number, month1Based: number, dayOfMonth: number): string {
  const maxDay = daysInCalendarMonth(year, month1Based);
  const clamped = Math.max(1, Math.min(dayOfMonth, maxDay));
  return formatIsoDateUtc(year, month1Based, clamped);
}

/**
 * Computes the initial nextDueDate for a newly created monthly recurring payment.
 * If dayOfMonth is today or later in the current month, picks this month; otherwise next month.
 */
export function computeInitialNextDueDate(dayOfMonth: number, todayIso: string): string {
  const [yStr, mStr, dStr] = todayIso.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  const todayDay = Number(dStr);
  const candidateThisMonth = clampDayInMonth(year, month, dayOfMonth);
  const candidateDay = Number(candidateThisMonth.slice(8, 10));
  if (candidateDay >= todayDay) {
    return candidateThisMonth;
  }
  const nextMonth = month === 12 ? 1 : month + 1;
  const nextYear = month === 12 ? year + 1 : year;
  return clampDayInMonth(nextYear, nextMonth, dayOfMonth);
}

/**
 * Advances a recurring due date by 1 calendar month, preserving the target dayOfMonth
 * (e.g. dayOfMonth=31: 2026-01-31 -> 2026-02-28 -> 2026-03-31).
 */
export function advanceRecurringDueDate(currentDueDateIso: string, dayOfMonth: number): string {
  const [yStr, mStr] = currentDueDateIso.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  const nextMonth = month === 12 ? 1 : month + 1;
  const nextYear = month === 12 ? year + 1 : year;
  return clampDayInMonth(nextYear, nextMonth, dayOfMonth);
}

/** Returns integer day difference (toIso - fromIso). */
export function diffIsoDays(fromIso: string, toIso: string): number {
  const [fy, fm, fd] = fromIso.split('-').map(Number);
  const [ty, tm, td] = toIso.split('-').map(Number);
  const fromMs = Date.UTC(fy!, fm! - 1, fd!);
  const toMs = Date.UTC(ty!, tm! - 1, td!);
  return Math.round((toMs - fromMs) / 86_400_000);
}

/**
 * Computes end-of-month spending pace forecast and safe daily limit for the current month.
 * Returns null if `month` is not the current month of `todayIso`.
 */
export function computeMonthlyPaceForecast(params: {
  month: string;
  todayIso: string;
  spentKopecks: number;
  budgetLimitKopecks: number;
}): MonthlyPaceForecast | null {
  const currentMonth = params.todayIso.slice(0, 7);
  if (params.month !== currentMonth) return null;

  const [yStr, mStr] = params.month.split('-');
  const year = Number(yStr);
  const monthNum = Number(mStr);
  if (!Number.isFinite(year) || !Number.isFinite(monthNum) || monthNum < 1 || monthNum > 12) {
    return null;
  }

  const totalDays = daysInCalendarMonth(year, monthNum);
  const todayDay = Math.max(1, Math.min(totalDays, Number(params.todayIso.slice(8, 10)) || 1));
  const daysRemaining = Math.max(1, totalDays - todayDay + 1);

  const spent = Math.max(0, Math.round(params.spentKopecks));
  const limit = Math.max(0, Math.round(params.budgetLimitKopecks));
  const dailyAvg = Math.round(spent / todayDay);
  const projected = Math.round((spent / todayDay) * totalDays);
  const remainingBudget = limit - spent;
  const isOverBudget = limit > 0 && spent > limit;
  const safeDailyBudget =
    limit > 0 ? Math.max(0, Math.floor(Math.max(0, remainingBudget) / daysRemaining)) : null;
  const projectedOverBudget = limit > 0 ? projected - limit : null;

  return {
    month: params.month,
    daysInMonth: totalDays,
    daysElapsed: todayDay,
    daysRemaining,
    spentKopecks: spent,
    dailyAverageKopecks: dailyAvg,
    projectedMonthSpentKopecks: projected,
    budgetLimitKopecks: limit,
    remainingBudgetKopecks: remainingBudget,
    safeDailyBudgetKopecks: safeDailyBudget,
    isOverBudget,
    projectedOverBudgetKopecks: projectedOverBudget,
  };
}
