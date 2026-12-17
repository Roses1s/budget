import { z } from 'zod';
import { gameReactionInputSchema } from './overview.js';
import {
  UNO_COLORS,
  UNO_MODES,
  UNO_RULE_SETS,
  type UnoCard,
  type UnoColor,
  type UnoMatchStatus,
  type UnoMode,
  type UnoPendingDrawType,
  type UnoRuleSet,
} from './uno-engine.js';

export * from './uno-engine.js';

export const createUnoMatchSchema = z.object({
  mode: z.enum(UNO_MODES),
  rules: z.enum(UNO_RULE_SETS).default('classic'),
  wager: z
    .string()
    .trim()
    .max(80, 'Желание не длиннее 80 символов')
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined)),
});

export const playUnoCardSchema = z
  .object({
    cardId: z.string().min(1).max(32).optional(),
    cardIds: z.array(z.string().min(1).max(32)).min(1).max(8).optional(),
    chosenColor: z.enum(UNO_COLORS).optional(),
    callUno: z.boolean().optional(),
  })
  .refine((v) => Boolean(v.cardId) || Boolean(v.cardIds && v.cardIds.length > 0), {
    message: 'Укажите карту для хода',
  })
  .refine((v) => !v.cardIds || new Set(v.cardIds).size === v.cardIds.length, {
    message: 'Нельзя выбрать одну и ту же карту дважды',
  })
  .transform((v) => ({
    cardIds: v.cardIds && v.cardIds.length > 0 ? v.cardIds : [v.cardId!],
    chosenColor: v.chosenColor,
    callUno: v.callUno,
  }));

export const unoCallSchema = z.object({
  action: z.enum(['declare', 'catch']),
});

export const unoReactionSchema = gameReactionInputSchema;

export interface UnoReaction {
  by: 'me' | 'opponent';
  text: string;
  at: number;
}

export interface UnoEventEntry {
  by: 'me' | 'opponent';
  type: 'play' | 'draw' | 'pass' | 'uno' | 'catch' | 'penalty';
  card?: UnoCard;
  cards?: UnoCard[];
  chosenColor?: UnoColor;
  count?: number;
  text: string;
  at: number;
}

export interface UnoBotStep {
  type: 'play' | 'draw' | 'pass' | 'uno' | 'catch' | 'penalty';
  card?: UnoCard;
  cards?: UnoCard[];
  chosenColor?: UnoColor;
  count?: number;
  humanPenaltyCount?: number;
  text: string;
  opponentCardCountAfter: number;
  activeColorAfter: UnoColor;
  topCardAfter: UnoCard;
  pendingDrawAfter: number;
  opponentUnoAfter: boolean;
}

export interface UnoPlayerSummaryStats {
  cardsPlayed: number;
  cardsDrawn: number;
  actionsPlayed: number;
  unoCatches: number;
  cardsLeft: number;
}

export interface UnoMatchSummaryStats {
  me: UnoPlayerSummaryStats;
  opponent: UnoPlayerSummaryStats;
  maxStack: number;
}

export interface UnoMatchSummaryDto {
  id: string;
  mode: UnoMode;
  rules: UnoRuleSet;
  status: UnoMatchStatus;
  opponentName: string;
  isMyTurn: boolean;
  myCardCount: number;
  opponentCardCount: number;
  didIWin: boolean | null;
  moveCount: number;
  wager: string | null;
  wagerClaimed: boolean;
  updatedAt: number;
  finishedAt: number | null;
}

export interface UnoMatchStateDto {
  id: string;
  mode: UnoMode;
  rules: UnoRuleSet;
  status: UnoMatchStatus;
  opponentName: string;
  isMyTurn: boolean;
  didIWin: boolean | null;
  moveCount: number;
  topCard: UnoCard;
  previousTopCards: UnoCard[];
  activeColor: UnoColor;
  deckCount: number;
  pendingDraw: number;
  pendingDrawType: UnoPendingDrawType | null;
  myHand: UnoCard[];
  playableCardIds: string[];
  drawnCardId: string | null;
  opponentCardCount: number;
  myUnoDeclared: boolean;
  opponentUnoDeclared: boolean;
  canDeclareUno: boolean;
  canCatchOpponentUno: boolean;
  recentEvents: UnoEventEntry[];
  lastReaction: UnoReaction | null;
  rematchMatchId: string | null;
  wager: string | null;
  wagerClaimed: boolean;
  wagerCouponId: string | null;
  matchSummary: UnoMatchSummaryStats | null;
  createdAt: number;
  updatedAt: number;
  finishedAt: number | null;
}

export interface UnoListResponse {
  activeMatches: UnoMatchSummaryDto[];
  recentMatches: UnoMatchSummaryDto[];
  pendingTurnsCount: number;
  stats: {
    pvpWins: number;
    pvpLosses: number;
    botWins: number;
    botLosses: number;
    currentWinStreak: number;
  };
}
