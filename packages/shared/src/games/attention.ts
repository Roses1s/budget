export type GameSlug = 'battleship' | 'gomoku' | 'quiz' | 'uno-deluxe';

export interface GamesAttentionItem {
  gameId: GameSlug;
  gameTitle: string;
  matchId: string;
  opponentName: string | null;
  actionLabel: string;
  wager: string | null;
  updatedAt: number;
}

export interface GamesWaitingItem {
  gameId: GameSlug;
  gameTitle: string;
  matchId: string;
  opponentName: string;
  statusLabel: string;
  wager: string | null;
  updatedAt: number;
  lastNudgeAt: number | null;
  nextNudgeAt: number | null;
}

export interface GamesUnclaimedPrizeItem {
  gameId: GameSlug;
  gameTitle: string;
  matchId: string;
  opponentName: string;
  wager: string;
  finishedAt: number;
}

export interface GamesAttentionResponse {
  pendingCount: number;
  byGame: Record<GameSlug, number>;
  pendingItem: GamesAttentionItem | null;
  pendingItems: GamesAttentionItem[];
  waitingItems: GamesWaitingItem[];
  unclaimedPrizes: GamesUnclaimedPrizeItem[];
}
