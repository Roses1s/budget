export type GameSlug = 'battleship' | 'wordle' | 'gomoku' | 'quiz' | 'uno' | 'uno-deluxe';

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
  pendingItems: GamesAttentionItem[];
}
