/**
 * Бэкенд-хелперы для PvP-ставок на желание (подбор иконки купона)
 * и преобразования внутренних быстрых реакций в клиентский DTO.
 */
import { type CouponIcon, type GameReactionDto } from '@budget/shared';
import { type GameMatchRow, type UserRow } from '../db/schema.js';

export interface InternalGameReaction {
  by: 'p1' | 'p2';
  text: string;
  at: number;
}

export function pickCouponIconForWager(wager: string): CouponIcon {
  const lower = wager.toLowerCase();
  if (lower.includes('кофе') || lower.includes('чай') || lower.includes('завтрак')) return 'Coffee';
  if (lower.includes('фильм') || lower.includes('кино') || lower.includes('сериал')) return 'Film';
  if (
    lower.includes('ужин') ||
    lower.includes('еда') ||
    lower.includes('десерт') ||
    lower.includes('пицц')
  ) {
    return 'Utensils';
  }
  if (lower.includes('массаж') || lower.includes('объя') || lower.includes('поцел')) return 'Heart';
  if (lower.includes('билет') || lower.includes('поход') || lower.includes('свидан'))
    return 'Ticket';
  return 'Gift';
}

export function toGameReactionDto(
  raw: InternalGameReaction | null | undefined,
  myRole: 'p1' | 'p2',
  row: GameMatchRow,
  usersMap: Map<string, UserRow>,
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
