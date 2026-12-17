import { describe, expect, it } from 'vitest';
import {
  advanceRecurringDueDate,
  computeInitialNextDueDate,
  computeMonthlyPaceForecast,
  diffIsoDays,
} from './recurring.js';

describe('recurring date & monthly pace helpers', () => {
  it('computes initial nextDueDate in current or next month with month-end clamping', () => {
    expect(computeInitialNextDueDate(15, '2026-12-15')).toBe('2026-12-15');
    expect(computeInitialNextDueDate(20, '2026-12-15')).toBe('2026-12-20');
    expect(computeInitialNextDueDate(10, '2026-12-15')).toBe('2027-01-10');
    expect(computeInitialNextDueDate(31, '2026-02-10')).toBe('2026-02-28');
  });

  it('advances recurring due dates preserving target dayOfMonth across short months and year wrap', () => {
    expect(advanceRecurringDueDate('2026-01-31', 31)).toBe('2026-02-28');
    expect(advanceRecurringDueDate('2026-02-28', 31)).toBe('2026-03-31');
    expect(advanceRecurringDueDate('2026-12-05', 5)).toBe('2027-01-05');
    expect(diffIsoDays('2026-12-15', '2026-12-20')).toBe(5);
    expect(diffIsoDays('2026-12-15', '2026-12-13')).toBe(-2);
  });

  it('computes monthly pace forecast and safe daily limit only for current month', () => {
    expect(
      computeMonthlyPaceForecast({
        month: '2026-11',
        todayIso: '2026-12-15',
        spentKopecks: 100_000,
        budgetLimitKopecks: 200_000,
      }),
    ).toBeNull();

    const forecast = computeMonthlyPaceForecast({
      month: '2026-12',
      todayIso: '2026-12-15',
      spentKopecks: 1_500_000, // 15 000 RUB in 15 days => 1 000 RUB/day
      budgetLimitKopecks: 3_200_000, // 32 000 RUB limit => 17 000 RUB left for 17 days => 1 000 RUB/day
    });
    expect(forecast).not.toBeNull();
    expect(forecast!.daysInMonth).toBe(31);
    expect(forecast!.daysElapsed).toBe(15);
    expect(forecast!.daysRemaining).toBe(17);
    expect(forecast!.dailyAverageKopecks).toBe(100_000);
    expect(forecast!.projectedMonthSpentKopecks).toBe(3_100_000);
    expect(forecast!.safeDailyBudgetKopecks).toBe(100_000);
    expect(forecast!.isOverBudget).toBe(false);
    expect(forecast!.projectedOverBudgetKopecks).toBe(-100_000);
  });

  it('handles over-budget state cleanly', () => {
    const over = computeMonthlyPaceForecast({
      month: '2026-12',
      todayIso: '2026-12-10',
      spentKopecks: 2_500_000,
      budgetLimitKopecks: 2_000_000,
    });
    expect(over?.isOverBudget).toBe(true);
    expect(over?.safeDailyBudgetKopecks).toBe(0);
    expect(over?.remainingBudgetKopecks).toBe(-500_000);
  });
});
