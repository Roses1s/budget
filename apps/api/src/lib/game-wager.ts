/**
 * Бэкенд-хелперы для PvP-ставок на желание (подбор иконки купона),
 * безопасного парсинга состояния матча и преобразования быстрых реакций в клиентский DTO.
 */
import { type CouponIcon, type GameReactionDto } from '@budget/shared';
import { type GameMatchRow } from '../db/schema.js';
import { HttpError } from './errors.js';

export interface InternalGameReaction {
  by: 'p1' | 'p2';
  text: string;
  at: number;
}

export function parseGameStateJson<T>(raw: string, gameLabel: string): T {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Non-object state payload');
    }
    return parsed as T;
  } catch {
    throw new HttpError(500, `Повреждённое состояние партии (${gameLabel})`);
  }
}

export function pickCouponIconForWager(wager: string): CouponIcon {
  const lower = wager.toLowerCase();
  if (lower.includes('кофе') || lower.includes('чай') || lower.includes('какао')) return 'Coffee';
  if (lower.includes('фильм') || lower.includes('кино') || lower.includes('сериал')) return 'Film';
  if (
    lower.includes('ужин') ||
    lower.includes('обед') ||
    lower.includes('завтрак') ||
    lower.includes('еда') ||
    lower.includes('десерт') ||
    lower.includes('пицц') ||
    lower.includes('роллы')
  ) {
    return 'Utensils';
  }
  if (lower.includes('спа') || lower.includes('ванн')) return 'Sparkles';
  if (
    lower.includes('массаж') ||
    lower.includes('объя') ||
    lower.includes('поцел') ||
    lower.includes('романт')
  ) {
    return 'Heart';
  }
  if (lower.includes('билет') || lower.includes('поход') || lower.includes('свидан')) {
    return 'Ticket';
  }
  return 'Gift';
}

export function toGameReactionDto(
  raw: InternalGameReaction | null | undefined,
  myRole: 'p1' | 'p2',
  row: GameMatchRow,
  usersMap: Map<string, { name: string }>,
): GameReactionDto | null {
  if (!raw) return null;
  const senderId = raw.by === 'p1' ? row.player1Id : row.player2Id;
  return {
    by: raw.by === myRole ? 'me' : 'opponent',
    senderName: (senderId ? usersMap.get(senderId)?.name : null) ?? 'Партнёр',
    text: raw.text,
    at: raw.at,
  };
}
