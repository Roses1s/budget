/**
 * Доменная логика и DTO-санитайзер «Морского боя»:
 * состояние партии, расчёт залпов (salvo), статистика точности/серий,
 * Zero-Leak санитайзер (никогда не отдаёт непотопленные корабли соперника)
 * и серверный ход бота.
 */
import {
  BOARD_SIZE,
  chooseBotShot,
  countAliveShips,
  getFleetTierCounts,
  getRemainingShipLengths,
  isShipSunk,
  resolveShot,
  type BattleshipListResponse,
  type BattleshipMatchStateDto,
  type BattleshipMatchSummaryDto,
  type BattleshipMatchSummaryStats,
  type BattleshipMode,
  type BattleshipPlayerSummaryStats,
  type BattleshipRuleSet,
  type BattleshipStatsDto,
  type BattleshipStatus,
  type ShipPlacement,
  type ShotLogEntry,
  type ShotRecord,
  type ShotResult,
} from '@budget/shared';
import { gameMatches, type GameMatchRow } from '../../db/schema.js';
import { compareMatchesByFinishedDesc, computeCurrentPvpStreak } from './lobby-stats.js';
import { generateId } from '../../lib/crypto.js';
import { HttpError } from '../../lib/errors.js';
import {
  assertGameParticipant,
  assertNoActivePvpMatch,
  otherGameRole,
  requireGamePartnerId,
  type GameDbLike,
  type GamePlayerRole,
  type PublicUsersMap,
} from '../../lib/game-routes.js';
import { parseGameStateJson } from '../../lib/game-wager.js';

export const BATTLESHIP_SLUG = 'battleship' as const;
const MAX_STORED_SHOT_LOG = 24;
const RECENT_SHOTS_LIMIT = 6;

interface PlayerBoardInternal {
  ready: boolean;
  ships: ShipPlacement[];
  /** Shots received ON this player's board (fired by the opponent) */
  shotsReceived: ShotRecord[];
}

interface InternalShotLogEntry {
  seq: number;
  shooter: GamePlayerRole;
  x: number;
  y: number;
  result: ShotResult;
}

interface InternalBattleshipReaction {
  shooter: GamePlayerRole;
  text: string;
  ts: number;
}

interface InternalStreaks {
  p1Current: number;
  p1Best: number;
  p2Current: number;
  p2Best: number;
}

interface BattleshipInternalState {
  p1: PlayerBoardInternal;
  p2: PlayerBoardInternal;
  rules?: BattleshipRuleSet;
  shotsLeftInTurn?: number;
  moveCount: number;
  lastShot: {
    shooter: GamePlayerRole;
    x: number;
    y: number;
    result: ShotResult;
  } | null;
  shotLog?: InternalShotLogEntry[];
  lastReaction?: InternalBattleshipReaction | null;
  rematchMatchId?: string | null;
  wager?: string | null;
  /** Legacy persisted flag; retain only when reading old `state_json` rows. */
  wagerClaimed?: boolean;
  wagerCouponId?: string | null;
  streaks?: InternalStreaks;
  firstBattleshipSunkBy?: GamePlayerRole | null;
}

type BattleshipBotMode = 'bot_easy' | 'bot_medium' | 'bot_hard';

export function parseBattleshipState(rowOrRaw: GameMatchRow | string): BattleshipInternalState {
  const raw = typeof rowOrRaw === 'string' ? rowOrRaw : rowOrRaw.stateJson;
  const parsed = parseGameStateJson<BattleshipInternalState>(raw, BATTLESHIP_SLUG);
  return {
    ...parsed,
    // Keep legacy `wagerClaimed` if present; do not inject `false` into new state JSON.
    rules: parsed.rules ?? 'classic',
    shotsLeftInTurn: parsed.shotsLeftInTurn ?? 1,
    shotLog: parsed.shotLog ?? [],
    lastReaction: parsed.lastReaction ?? null,
    rematchMatchId: parsed.rematchMatchId ?? null,
    wager: parsed.wager ?? null,
    wagerCouponId: parsed.wagerCouponId ?? null,
    streaks: parsed.streaks,
    firstBattleshipSunkBy: parsed.firstBattleshipSunkBy ?? null,
  };
}

export function isBattleshipBotMode(mode: string): mode is BattleshipBotMode {
  return mode === 'bot_easy' || mode === 'bot_medium' || mode === 'bot_hard';
}

function botDifficultyForMode(mode: BattleshipBotMode) {
  if (mode === 'bot_hard') return 'hard' as const;
  if (mode === 'bot_medium') return 'medium' as const;
  return 'easy' as const;
}

function countUnshotCells(shots: readonly ShotRecord[]): number {
  return Math.max(0, BOARD_SIZE * BOARD_SIZE - shots.length);
}

export function computeSalvoCount(
  shooterBoard: PlayerBoardInternal,
  targetBoard: PlayerBoardInternal,
): number {
  const alive = Math.max(1, countAliveShips(shooterBoard.ships, shooterBoard.shotsReceived));
  const availableTargets = countUnshotCells(targetBoard.shotsReceived);
  return Math.max(0, Math.min(alive, availableTargets));
}

function recordShotStats(
  state: BattleshipInternalState,
  shooter: GamePlayerRole,
  result: ShotResult,
  sunkShipLength: number | null,
): void {
  const streaks: InternalStreaks = state.streaks ?? {
    p1Current: 0,
    p1Best: 0,
    p2Current: 0,
    p2Best: 0,
  };
  const isHit = result === 'hit' || result === 'sunk';
  if (shooter === 'p1') {
    streaks.p1Current = isHit ? streaks.p1Current + 1 : 0;
    if (streaks.p1Current > streaks.p1Best) streaks.p1Best = streaks.p1Current;
  } else {
    streaks.p2Current = isHit ? streaks.p2Current + 1 : 0;
    if (streaks.p2Current > streaks.p2Best) streaks.p2Best = streaks.p2Current;
  }
  state.streaks = streaks;

  if (result === 'sunk' && sunkShipLength === 4 && !state.firstBattleshipSunkBy) {
    state.firstBattleshipSunkBy = shooter;
  }
}

function appendShotLog(
  state: BattleshipInternalState,
  shooter: GamePlayerRole,
  x: number,
  y: number,
  result: ShotResult,
): void {
  const log = state.shotLog ?? [];
  log.push({ seq: state.moveCount, shooter, x, y, result });
  state.shotLog =
    log.length > MAX_STORED_SHOT_LOG ? log.slice(log.length - MAX_STORED_SHOT_LOG) : log;
}

function buildPlayerSummaryStats(
  targetBoard: PlayerBoardInternal,
  bestStreak: number | null,
): BattleshipPlayerSummaryStats {
  const realShots = targetBoard.shotsReceived.filter((s) => !s.auto);
  const hits = realShots.filter((s) => s.result === 'hit' || s.result === 'sunk').length;
  const shots = realShots.length;
  const accuracyPercent = shots > 0 ? Math.round((hits / shots) * 100) : 0;
  const totalShips = targetBoard.ships.length;
  const aliveShips =
    totalShips > 0 ? countAliveShips(targetBoard.ships, targetBoard.shotsReceived) : 0;
  return {
    shots,
    hits,
    accuracyPercent,
    bestStreak,
    sunkShips: Math.max(0, totalShips - aliveShips),
  };
}

function opponentLabel(
  row: GameMatchRow,
  myRole: GamePlayerRole,
  usersById: PublicUsersMap,
): { name: string; avatarColor: string | null } {
  if (row.mode === 'bot_easy') return { name: 'Бот (лёгкий)', avatarColor: null };
  if (row.mode === 'bot_medium') return { name: 'Бот (средний)', avatarColor: null };
  if (row.mode === 'bot_hard') return { name: 'Бот (сложный)', avatarColor: null };
  const oppId = myRole === 'p1' ? row.player2Id : row.player1Id;
  const opp = oppId ? usersById.get(oppId) : undefined;
  return {
    name: opp?.name ?? 'Партнёр',
    avatarColor: opp?.avatarColor ?? null,
  };
}

function toBattleshipSummaryDto(
  row: GameMatchRow,
  userId: string,
  state: BattleshipInternalState,
  usersById: PublicUsersMap,
): BattleshipMatchSummaryDto {
  const myRole = assertGameParticipant(BATTLESHIP_SLUG, row, userId);
  const opp = opponentLabel(row, myRole, usersById);
  const winnerRole = row.winnerRole ?? null;
  const myInternal = myRole === 'p1' ? state.p1 : state.p2;
  const isMyTurn = row.status === 'playing' && row.turnPlayer === myRole;
  const rules: BattleshipRuleSet = state.rules ?? 'classic';

  return {
    id: row.id,
    mode: row.mode as BattleshipMode,
    rules,
    status: row.status,
    myRole,
    opponentName: opp.name,
    opponentAvatarColor: opp.avatarColor,
    isMyTurn,
    needsMySetup: row.status === 'setup' && !myInternal.ready,
    shotsLeftInTurn: isMyTurn ? (state.shotsLeftInTurn ?? 1) : 0,
    winnerRole,
    didIWin: winnerRole ? winnerRole === myRole : null,
    moveCount: state.moveCount,
    wager: state.wager ?? null,
    wagerClaimed: Boolean(state.wagerClaimed || state.wagerCouponId),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    finishedAt: row.finishedAt,
  };
}

/**
 * STRICT PRIVACY SANITIZER:
 * Never returns opponent's unsunk ships while status !== 'finished'.
 */
export function sanitizeBattleshipStateForUser(
  row: GameMatchRow,
  userId: string,
  usersById: PublicUsersMap,
): BattleshipMatchStateDto {
  const myRole = assertGameParticipant(BATTLESHIP_SLUG, row, userId);
  const state = parseBattleshipState(row);
  const myInternal = myRole === 'p1' ? state.p1 : state.p2;
  const oppInternal = myRole === 'p1' ? state.p2 : state.p1;
  const summary = toBattleshipSummaryDto(row, userId, state, usersById);

  const revealedShips =
    row.status === 'finished'
      ? oppInternal.ships
      : oppInternal.ships.filter((ship) => isShipSunk(ship, oppInternal.shotsReceived));

  const recentShots: ShotLogEntry[] = (state.shotLog ?? [])
    .slice(-RECENT_SHOTS_LIMIT)
    .map((entry) => ({
      seq: entry.seq,
      by: entry.shooter === myRole ? 'me' : 'opponent',
      x: entry.x,
      y: entry.y,
      result: entry.result,
    }));

  return {
    ...summary,
    myBoard: {
      ready: myInternal.ready,
      ships: myInternal.ships,
      incomingShots: myInternal.shotsReceived,
      shipsAlive: myInternal.ready
        ? countAliveShips(myInternal.ships, myInternal.shotsReceived)
        : 0,
      fleetTiers: myInternal.ready
        ? getFleetTierCounts(myInternal.ships, myInternal.shotsReceived)
        : [],
    },
    opponentBoard: {
      ready: oppInternal.ready,
      revealedShips,
      myShots: oppInternal.shotsReceived,
      shipsAlive: oppInternal.ready
        ? countAliveShips(oppInternal.ships, oppInternal.shotsReceived)
        : 0,
      fleetTiers: oppInternal.ready
        ? getFleetTierCounts(oppInternal.ships, oppInternal.shotsReceived)
        : [],
    },
    lastShot: state.lastShot
      ? {
          by: state.lastShot.shooter === myRole ? 'me' : 'opponent',
          x: state.lastShot.x,
          y: state.lastShot.y,
          result: state.lastShot.result,
        }
      : null,
    recentShots,
    lastReaction: state.lastReaction
      ? {
          by: state.lastReaction.shooter === myRole ? 'me' : 'opponent',
          senderName:
            state.lastReaction.shooter === myRole
              ? (usersById.get(userId)?.name ?? 'Вы')
              : summary.opponentName,
          text: state.lastReaction.text,
          at: state.lastReaction.ts,
        }
      : null,
    rematchMatchId: state.rematchMatchId ?? null,
    wagerCouponId: state.wagerCouponId ?? null,
    matchSummary:
      row.status === 'finished'
        ? ({
            me: buildPlayerSummaryStats(
              oppInternal,
              state.streaks
                ? myRole === 'p1'
                  ? state.streaks.p1Best
                  : state.streaks.p2Best
                : null,
            ),
            opponent: buildPlayerSummaryStats(
              myInternal,
              state.streaks
                ? myRole === 'p1'
                  ? state.streaks.p2Best
                  : state.streaks.p1Best
                : null,
            ),
            firstBattleshipSunkBy: state.firstBattleshipSunkBy
              ? state.firstBattleshipSunkBy === myRole
                ? 'me'
                : 'opponent'
              : null,
          } satisfies BattleshipMatchSummaryStats)
        : null,
  };
}

export function buildBattleshipListResponse(
  rows: GameMatchRow[],
  userId: string,
  myName: string,
  usersById: PublicUsersMap,
): BattleshipListResponse {
  const partner = Array.from(usersById.values()).find((u) => u.id !== userId) ?? null;
  const activeMatches: BattleshipMatchSummaryDto[] = [];
  const recentMatches: BattleshipMatchSummaryDto[] = [];
  const stats: BattleshipStatsDto = {
    botWins: 0,
    botLosses: 0,
    pvpMyWins: 0,
    pvpPartnerWins: 0,
    myName,
    partnerName: partner?.name ?? null,
    pvpCurrentStreak: null,
    bestAccuracyPercent: null,
    fastestWinMoves: null,
  };

  let pendingTurnsCount = 0;
  const finishedEntries: Array<{
    finishedAt: number;
    row: GameMatchRow;
    state: BattleshipInternalState;
    summary: BattleshipMatchSummaryDto;
  }> = [];

  for (const row of rows) {
    const state = parseBattleshipState(row);
    const summary = toBattleshipSummaryDto(row, userId, state, usersById);

    if (row.status === 'setup' || row.status === 'playing') {
      activeMatches.push(summary);
      if (summary.isMyTurn || summary.needsMySetup) {
        pendingTurnsCount += 1;
      }
    } else if (row.status === 'finished') {
      finishedEntries.push({
        finishedAt: row.finishedAt ?? row.updatedAt,
        row,
        state,
        summary,
      });
    }
  }

  finishedEntries.sort((a, b) => compareMatchesByFinishedDesc(a.row, b.row));
  const pvpFinishedOutcomes: Array<'win' | 'lose'> = [];

  for (const { row, state, summary } of finishedEntries) {
    if (recentMatches.length < 10) {
      recentMatches.push(summary);
    }

    if (row.mode === 'pvp') {
      const oppBoard = summary.myRole === 'p1' ? state.p2 : state.p1;
      const manualShots = oppBoard.shotsReceived.filter((s) => !s.auto);
      const hits = manualShots.filter((s) => s.result === 'hit' || s.result === 'sunk').length;

      // Согласовано с достижением `sniper`: только PvP и только полный разгром флота (hits >= 20),
      // чтобы бот-матчи и ранние сдачи после 5/5 попаданий не искажали рекорд.
      if (hits >= 20 && manualShots.length > 0) {
        const acc = Math.round((hits / manualShots.length) * 100);
        if (stats.bestAccuracyPercent === null || acc > stats.bestAccuracyPercent) {
          stats.bestAccuracyPercent = acc;
        }
      }

      if (summary.didIWin === true && hits >= 20) {
        if (stats.fastestWinMoves === null || manualShots.length < stats.fastestWinMoves) {
          stats.fastestWinMoves = manualShots.length;
        }
      }

      if (summary.didIWin === true) {
        stats.pvpMyWins += 1;
        pvpFinishedOutcomes.push('win');
      } else if (summary.didIWin === false) {
        stats.pvpPartnerWins += 1;
        pvpFinishedOutcomes.push('lose');
      }
    } else if (summary.didIWin === true) {
      stats.botWins += 1;
    } else if (summary.didIWin === false) {
      stats.botLosses += 1;
    }
  }

  stats.pvpCurrentStreak = computeCurrentPvpStreak(pvpFinishedOutcomes);

  return { activeMatches, recentMatches, stats, pendingTurnsCount };
}

/**
 * Inserts a new Battleship match using the caller's transaction (`tx`) directly
 * so callers (both `POST /matches` and `POST /rematch`) never open nested transactions.
 */
export function insertNewBattleshipMatch(
  tx: GameDbLike,
  params: {
    userId: string;
    mode: BattleshipMode;
    rules: BattleshipRuleSet;
    wager?: string | null;
    timestamp: number;
    botFleet: readonly ShipPlacement[] | null;
  },
): GameMatchRow {
  const { userId, mode, rules, timestamp } = params;
  const isBot = isBattleshipBotMode(mode);
  if (isBot && !params.botFleet) {
    throw new Error('Generate the bot fleet before opening the database transaction');
  }
  const cleanWager = !isBot && params.wager?.trim() ? params.wager.trim() : null;

  let player2Id: string | null = null;
  if (!isBot) {
    assertNoActivePvpMatch(tx, BATTLESHIP_SLUG);
    player2Id = requireGamePartnerId(
      tx,
      userId,
      'Для игры онлайн нужен второй зарегистрированный участник',
    );
  }

  const initialState: BattleshipInternalState = {
    p1: { ready: false, ships: [], shotsReceived: [] },
    p2: isBot
      ? { ready: true, ships: [...(params.botFleet ?? [])], shotsReceived: [] }
      : { ready: false, ships: [], shotsReceived: [] },
    rules,
    shotsLeftInTurn: 1,
    moveCount: 0,
    lastShot: null,
    shotLog: [],
    lastReaction: null,
    rematchMatchId: null,
    wager: cleanWager,
    wagerCouponId: null,
    streaks: { p1Current: 0, p1Best: 0, p2Current: 0, p2Best: 0 },
    firstBattleshipSunkBy: null,
  };

  const created: GameMatchRow = {
    id: generateId('bsm'),
    gameId: BATTLESHIP_SLUG,
    mode,
    status: 'setup',
    player1Id: userId,
    player2Id,
    turnPlayer: 'p1',
    winnerRole: null,
    stateJson: JSON.stringify(initialState),
    createdAt: timestamp,
    updatedAt: timestamp,
    finishedAt: null,
  };
  tx.insert(gameMatches).values(created).run();
  return created;
}

function fireSingleBotShot(
  state: BattleshipInternalState,
  difficulty: 'easy' | 'medium' | 'hard',
): { x: number; y: number; result: ShotResult; allSunk: boolean } {
  const remainingLengths = getRemainingShipLengths(state.p1.ships, state.p1.shotsReceived);
  const pick = chooseBotShot(state.p1.shotsReceived, difficulty, Math.random, remainingLengths);
  const botOutcome = resolveShot(state.p1.ships, state.p1.shotsReceived, pick.x, pick.y);
  state.p1.shotsReceived = botOutcome.newShots;
  state.moveCount += 1;
  state.lastShot = { shooter: 'p2', x: pick.x, y: pick.y, result: botOutcome.result };
  appendShotLog(state, 'p2', pick.x, pick.y, botOutcome.result);
  recordShotStats(state, 'p2', botOutcome.result, botOutcome.sunkShip?.length ?? null);
  return { x: pick.x, y: pick.y, result: botOutcome.result, allSunk: botOutcome.allSunk };
}

export function applyBattleshipShot(params: {
  state: BattleshipInternalState;
  mode: string;
  role: GamePlayerRole;
  x: number;
  y: number;
  timestamp: number;
}): {
  nextStatus: BattleshipStatus;
  nextTurn: GamePlayerRole;
  winnerRole: GamePlayerRole | null;
  finishedAt: number | null;
  shotResult: ShotResult;
  botShots: Array<{ x: number; y: number; result: ShotResult }>;
} {
  const { state, mode, role, x, y, timestamp } = params;
  const rules: BattleshipRuleSet = state.rules ?? 'classic';
  const oppRole = otherGameRole(role);
  const shooterBoard = role === 'p1' ? state.p1 : state.p2;
  const targetBoard = oppRole === 'p1' ? state.p1 : state.p2;

  let outcome;
  try {
    outcome = resolveShot(targetBoard.ships, targetBoard.shotsReceived, x, y);
  } catch (err) {
    throw new HttpError(400, err instanceof Error ? err.message : 'Некорректный выстрел');
  }

  targetBoard.shotsReceived = outcome.newShots;
  state.moveCount += 1;
  state.lastShot = { shooter: role, x, y, result: outcome.result };
  appendShotLog(state, role, x, y, outcome.result);
  recordShotStats(state, role, outcome.result, outcome.sunkShip?.length ?? null);

  let nextStatus: BattleshipStatus = 'playing';
  let nextTurn: GamePlayerRole = role;
  let winnerRole: GamePlayerRole | null = null;
  let finishedAt: number | null = null;
  const botShots: Array<{ x: number; y: number; result: ShotResult }> = [];

  if (outcome.allSunk) {
    state.shotsLeftInTurn = 0;
    return {
      nextStatus: 'finished',
      nextTurn: role,
      winnerRole: role,
      finishedAt: timestamp,
      shotResult: outcome.result,
      botShots,
    };
  }

  let turnPasses = false;
  if (rules === 'salvo') {
    const left = Math.max(0, (state.shotsLeftInTurn ?? 1) - 1);
    const remainingTargets = countUnshotCells(targetBoard.shotsReceived);
    if (left > 0 && remainingTargets > 0) {
      state.shotsLeftInTurn = Math.min(left, remainingTargets);
    } else {
      turnPasses = true;
    }
  } else if (outcome.result === 'miss') {
    turnPasses = true;
  } else {
    state.shotsLeftInTurn = 1;
  }

  if (turnPasses) {
    nextTurn = oppRole;
    state.shotsLeftInTurn = rules === 'salvo' ? computeSalvoCount(targetBoard, shooterBoard) : 1;

    if (isBattleshipBotMode(mode)) {
      const difficulty = botDifficultyForMode(mode);

      if (rules === 'salvo') {
        const salvoShots = computeSalvoCount(state.p2, state.p1);
        for (let i = 0; i < salvoShots && nextStatus === 'playing'; i += 1) {
          if (countUnshotCells(state.p1.shotsReceived) === 0) break;
          const shot = fireSingleBotShot(state, difficulty);
          botShots.push({ x: shot.x, y: shot.y, result: shot.result });
          if (shot.allSunk) {
            nextStatus = 'finished';
            winnerRole = 'p2';
            finishedAt = timestamp;
            state.shotsLeftInTurn = 0;
          }
        }
        if (nextStatus === 'playing') {
          nextTurn = 'p1';
          state.shotsLeftInTurn = computeSalvoCount(state.p1, state.p2);
        }
      } else {
        for (let guard = 0; guard < 100 && nextStatus === 'playing'; guard += 1) {
          if (countUnshotCells(state.p1.shotsReceived) === 0) break;
          const shot = fireSingleBotShot(state, difficulty);
          botShots.push({ x: shot.x, y: shot.y, result: shot.result });
          if (shot.allSunk) {
            nextStatus = 'finished';
            winnerRole = 'p2';
            finishedAt = timestamp;
            state.shotsLeftInTurn = 0;
          } else if (shot.result === 'miss') {
            break;
          }
        }
        // Safety invariant: never leave turn stuck on bot if game is still playing
        if (nextStatus === 'playing') {
          nextTurn = 'p1';
          state.shotsLeftInTurn = 1;
        }
      }
    }
  }

  return { nextStatus, nextTurn, winnerRole, finishedAt, shotResult: outcome.result, botShots };
}
