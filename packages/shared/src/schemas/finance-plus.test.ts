import { describe, expect, it } from 'vitest';
import { computeChallengeProgress, createMonthlyChallengeSchema } from './finance-plus.js';

describe('computeChallengeProgress', () => {
  it('evaluates limit challenge on pace, warning, over, and achieved for past month', () => {
    const ok = computeChallengeProgress('category_limit', 100_000, 40_000, '2026-12', '2026-12-15');
    expect(ok.status).toBe('ok');
    expect(ok.percent).toBe(40);
    expect(ok.remainingAmount).toBe(60_000);

    const warn = computeChallengeProgress(
      'category_limit',
      100_000,
      85_000,
      '2026-12',
      '2026-12-15',
    );
    expect(warn.status).toBe('warning');

    const over = computeChallengeProgress(
      'category_limit',
      100_000,
      120_000,
      '2026-12',
      '2026-12-15',
    );
    expect(over.status).toBe('over');
    expect(over.remainingAmount).toBe(-20_000);

    const pastAchieved = computeChallengeProgress(
      'total_expense_limit',
      100_000,
      90_000,
      '2026-11',
      '2026-12-15',
    );
    expect(pastAchieved.status).toBe('achieved');
  });

  it('evaluates savings_target challenge', () => {
    const done = computeChallengeProgress(
      'savings_target',
      500_000,
      550_000,
      '2026-12',
      '2026-12-15',
    );
    expect(done.status).toBe('achieved');
    expect(done.remainingAmount).toBe(0);

    const behind = computeChallengeProgress(
      'savings_target',
      500_000,
      50_000,
      '2026-12',
      '2026-12-20',
    );
    expect(behind.status).toBe('warning');
  });

  it('requires categoryId when kind is category_limit', () => {
    expect(
      createMonthlyChallengeSchema.safeParse({
        month: '2026-12',
        title: 'Кофе',
        kind: 'category_limit',
        categoryId: null,
        targetAmount: 300_000,
      }).success,
    ).toBe(false);

    expect(
      createMonthlyChallengeSchema.safeParse({
        month: '2026-12',
        title: 'Отложить',
        kind: 'savings_target',
        categoryId: null,
        targetAmount: 1_000_000,
      }).success,
    ).toBe(true);
  });
});
