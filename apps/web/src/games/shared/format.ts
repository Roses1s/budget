import { pluralizeRu } from '@budget/shared';

export { pluralizeRu };

export function formatMovesCount(count: number): string {
  return `${count} ${pluralizeRu(count, 'ход', 'хода', 'ходов')}`;
}

export function formatShotsCount(count: number): string {
  return `${count} ${pluralizeRu(count, 'выстрел', 'выстрела', 'выстрелов')}`;
}
