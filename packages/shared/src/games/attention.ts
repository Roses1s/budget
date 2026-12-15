export type GameSlug = 'battleship' | 'wordle' | 'gomoku' | 'quiz';

export interface GamesAttentionItem {
  gameId: GameSlug;
  gameTitle: string;
  matchId: string;
  opponentName: string | null;
  actionLabel: string;
  updatedAt: number;
}

export interface GamesAttentionResponse {
  pendingCount: number;
  byGame: Record<GameSlug, number>;
  pendingItem: GamesAttentionItem | null;
}
