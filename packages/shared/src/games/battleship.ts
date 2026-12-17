import { z } from 'zod';
import {
  BATTLESHIP_MODES,
  BATTLESHIP_QUICK_PHRASES,
  BATTLESHIP_RULE_SETS,
  BATTLESHIP_STATUSES,
  BOARD_SIZE,
  FLEET_SIZES,
  SHIP_ORIENTATIONS,
  type BattleshipMode,
  type BattleshipRuleSet,
  type BattleshipStatus,
  type FleetTierStatus,
  type ShipPlacement,
  type ShotRecord,
  type ShotResult,
} from './battleship-engine.js';

export * from './battleship-engine.js';

export const battleshipModeSchema = z.enum(BATTLESHIP_MODES);
export const battleshipRuleSetSchema = z.enum(BATTLESHIP_RULE_SETS);
export const battleshipStatusSchema = z.enum(BATTLESHIP_STATUSES);
export const orientationSchema = z.enum(SHIP_ORIENTATIONS);

export const coordSchema = z.object({
  x: z
    .number()
    .int()
    .min(0)
    .max(BOARD_SIZE - 1),
  y: z
    .number()
    .int()
    .min(0)
    .max(BOARD_SIZE - 1),
});

export const shipPlacementSchema = z.object({
  id: z.string().min(1).max(32),
  x: z
    .number()
    .int()
    .min(0)
    .max(BOARD_SIZE - 1),
  y: z
    .number()
    .int()
    .min(0)
    .max(BOARD_SIZE - 1),
  length: z.number().int().min(1).max(4),
  orientation: orientationSchema,
});

export const submitFleetSchema = z.object({
  ships: z
    .array(shipPlacementSchema)
    .length(FLEET_SIZES.length, 'На поле должно быть ровно 10 кораблей'),
});

export const createBattleshipMatchSchema = z.object({
  mode: battleshipModeSchema,
  rules: battleshipRuleSetSchema.optional().default('classic'),
  wager: z.string().trim().max(80, 'Ставка не длиннее 80 символов').optional().default(''),
});

export const fireShotSchema = coordSchema;

export const sendReactionSchema = z.object({
  text: z.enum(BATTLESHIP_QUICK_PHRASES),
});

export interface ShotLogEntry {
  seq: number;
  by: 'me' | 'opponent';
  x: number;
  y: number;
  result: ShotResult;
}

export interface MatchReactionDto {
  by: 'me' | 'opponent';
  text: string;
  ts: number;
}

export interface BattleshipPlayerSummaryStats {
  shots: number;
  hits: number;
  accuracyPercent: number;
  bestStreak: number | null;
  sunkShips: number;
}

export interface BattleshipMatchSummaryStats {
  me: BattleshipPlayerSummaryStats;
  opponent: BattleshipPlayerSummaryStats;
  firstBattleshipSunkBy: 'me' | 'opponent' | null;
}

export interface BattleshipMatchSummaryDto {
  id: string;
  mode: BattleshipMode;
  rules: BattleshipRuleSet;
  status: BattleshipStatus;
  myRole: 'p1' | 'p2';
  opponentName: string;
  opponentAvatarColor: string | null;
  isMyTurn: boolean;
  needsMySetup: boolean;
  shotsLeftInTurn: number;
  winnerRole: 'p1' | 'p2' | null;
  didIWin: boolean | null;
  moveCount: number;
  wager: string | null;
  wagerClaimed: boolean;
  createdAt: number;
  updatedAt: number;
  finishedAt: number | null;
}

export interface BattleshipMatchStateDto extends BattleshipMatchSummaryDto {
  myBoard: {
    ready: boolean;
    ships: ShipPlacement[];
    incomingShots: ShotRecord[];
    shipsAlive: number;
    fleetTiers: FleetTierStatus[];
  };
  opponentBoard: {
    ready: boolean;
    /** Strictly ONLY ships that are already completely sunk (or revealed after status === 'finished') */
    revealedShips: ShipPlacement[];
    myShots: ShotRecord[];
    shipsAlive: number;
    fleetTiers: FleetTierStatus[];
  };
  lastShot: {
    by: 'me' | 'opponent';
    x: number;
    y: number;
    result: ShotResult;
  } | null;
  recentShots: ShotLogEntry[];
  lastReaction: MatchReactionDto | null;
  rematchMatchId: string | null;
  wagerCouponId: string | null;
  matchSummary: BattleshipMatchSummaryStats | null;
}

export interface BattleshipStatsDto {
  botWins: number;
  botLosses: number;
  pvpMyWins: number;
  pvpPartnerWins: number;
  myName: string;
  partnerName: string | null;
  pvpCurrentStreak: {
    by: 'me' | 'partner';
    count: number;
  } | null;
  bestAccuracyPercent: number | null;
  fastestWinMoves: number | null;
}

export interface BattleshipListResponse {
  activeMatches: BattleshipMatchSummaryDto[];
  recentMatches: BattleshipMatchSummaryDto[];
  stats: BattleshipStatsDto;
  pendingTurnsCount: number;
}
