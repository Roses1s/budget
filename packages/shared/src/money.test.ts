import { describe, expect, it } from 'vitest';
import { formatMoney, parseMoneyExpressionToKopecks, parseMoneyToKopecks } from './money.js';

describe('money utilities', () => {
  it('formats integer kopecks in ru-RU without float errors', () => {
    expect(formatMoney(123456)).toBe('1\u00A0234,56\u00A0₽');
    expect(formatMoney(0)).toBe('0,00\u00A0₽');
    expect(formatMoney(-50000)).toBe('−500,00\u00A0₽');
    expect(formatMoney(50000, { showSign: true, hideZeroKopecks: true })).toBe('+500\u00A0₽');
    expect(formatMoney(105, { hideZeroKopecks: true })).toBe('1,05\u00A0₽');
  });

  it('parses decimal input with comma or dot strictly to integer kopecks', () => {
    expect(parseMoneyToKopecks('1234,56')).toBe(123456);
    expect(parseMoneyToKopecks('1 234.56')).toBe(123456);
    expect(parseMoneyToKopecks('19.99')).toBe(1999);
    expect(parseMoneyToKopecks('0,1')).toBe(10);
    expect(parseMoneyToKopecks('100')).toBe(10000);
    expect(parseMoneyToKopecks('12,345')).toBeNull();
    expect(parseMoneyToKopecks('-10')).toBeNull();
    expect(parseMoneyToKopecks('')).toBeNull();
    expect(parseMoneyToKopecks('abc')).toBeNull();
  });

  it('evaluates receipt +/- expressions strictly in integer kopecks', () => {
    expect(parseMoneyExpressionToKopecks('350')).toEqual({ kopecks: 35000, isExpression: false });
    expect(parseMoneyExpressionToKopecks('350+420')).toEqual({
      kopecks: 77000,
      isExpression: true,
    });
    expect(parseMoneyExpressionToKopecks('1 200,50 − 150.25 + 9,75')).toEqual({
      kopecks: 106000,
      isExpression: true,
    });
    expect(parseMoneyExpressionToKopecks('0,1+0,2')).toEqual({ kopecks: 30, isExpression: true });
    expect(parseMoneyExpressionToKopecks('350+')).toBeNull();
    expect(parseMoneyExpressionToKopecks('100-150')).toBeNull();
    expect(parseMoneyExpressionToKopecks('100-100')).toBeNull();
    expect(parseMoneyExpressionToKopecks('+100')).toBeNull();
    expect(parseMoneyExpressionToKopecks('100++50')).toBeNull();
  });
});
