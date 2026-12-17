/** Возвращает правильную форму слова в русском языке для целого неотрицательного числа. */
export function pluralizeRu(count: number, one: string, few: string, many: string): string {
  const abs = Math.abs(Math.trunc(count));
  const mod100 = abs % 100;
  if (mod100 >= 11 && mod100 <= 19) return many;
  const mod10 = abs % 10;
  if (mod10 === 1) return one;
  if (mod10 >= 2 && mod10 <= 4) return few;
  return many;
}

export function formatMovesCount(count: number): string {
  return `${count} ${pluralizeRu(count, 'ход', 'хода', 'ходов')}`;
}

export function formatShotsCount(count: number): string {
  return `${count} ${pluralizeRu(count, 'выстрел', 'выстрела', 'выстрелов')}`;
}
