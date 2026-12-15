const rubFormatter = new Intl.NumberFormat('ru-RU', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const rubFormatterWhole = new Intl.NumberFormat('ru-RU', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

export interface FormatMoneyOptions {
  showSign?: boolean;
  hideZeroKopecks?: boolean;
}

/**
 * Formats integer kopecks as Russian Rubles (e.g. 123456 -> "1 234,56 ₽").
 * Never uses floating-point arithmetic for rounding/splitting.
 */
export function formatMoney(kopecks: number, options: FormatMoneyOptions = {}): string {
  if (!Number.isSafeInteger(kopecks)) {
    throw new RangeError(`Expected safe integer kopecks, got: ${kopecks}`);
  }

  const isNegative = kopecks < 0;
  const abs = Math.abs(kopecks);
  const rubles = Math.trunc(abs / 100);
  const kop = abs % 100;

  let formatted: string;
  if (options.hideZeroKopecks && kop === 0) {
    formatted = rubFormatterWhole.format(rubles);
  } else {
    // Combine integer rubles and 2-digit kopecks cleanly using ru-RU grouping
    const groupedRubles = rubFormatterWhole.format(rubles);
    formatted = `${groupedRubles},${String(kop).padStart(2, '0')}`;
  }

  const sign = isNegative ? '−' : options.showSign && kopecks > 0 ? '+' : '';
  return `${sign}${formatted}\u00A0₽`;
}

/**
 * Strictly parses a user-entered monetary string (accepting both "," and "." as decimal separator,
 * plus spaces / NBSP) into integer kopecks. Returns null on invalid input.
 */
export function parseMoneyToKopecks(raw: string): number | null {
  const cleaned = raw.replace(/[\s\u00A0\u202F₽]/g, '').trim();
  if (!cleaned) return null;

  const match = /^(\d+)(?:[.,](\d{0,2}))?$/.exec(cleaned);
  if (!match) return null;

  const rubStr = match[1];
  const kopStr = (match[2] ?? '').padEnd(2, '0');
  if (!rubStr) return null;

  const rubles = Number(rubStr);
  const kopecks = Number(kopStr);
  const total = rubles * 100 + kopecks;

  if (!Number.isSafeInteger(total)) return null;
  return total;
}

// Keep unused formatter reference clean for future use if needed
export { rubFormatter };
