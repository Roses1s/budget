import {
  BOARD_SIZE,
  chooseBotShot,
  countAliveShips,
  createBattleshipMatchSchema,
  fireShotSchema,
  generateRandomFleet,
  getFleetTierCounts,
  getRemainingShipLengths,
  isShipSunk,
  resolveShot,
  sendReactionSchema,
  submitFleetSchema,
  validateFleetPlacement,
  type BattleshipListResponse,
  type BattleshipMatchStateDto,
  type BattleshipMatchSummaryDto,
  type BattleshipMatchSummaryStats,
  type BattleshipMode,
  type BattleshipPlayerSummaryStats,
  type BattleshipRuleSet,
  type BattleshipStatsDto,
  type BattleshipStatus,
  type CouponIcon,
  type ShipPlacement,
  type ShotLogEntry,
  type ShotRecord,
  type ShotResult,
} from '@budget/shared';
import { and, desc, eq, inArray, ne, or } from 'drizzle-orm';
import { type FastifyInstance } from 'fastify';
import { z } from 'zod';
import { type AppDb } from '../db/index.js';
import { coupons, gameMatches, users, type GameMatchRow, type UserRow } from '../db/schema.js';
import { type AppEnv } from '../env.js';
import { generateId } from '../lib/crypto.js';
import { HttpError } from '../lib/errors.js';
import { createRequireAuth } from '../plugins/auth.js';
import { truncatePushText, type PushService } from '../push/service.js';
import { type RealtimeHub } from '../realtime/hub.js';

const GAME_ID = 'battleship';
const MAX_STORED_SHOT_LOG = 24;
const RECENT_SHOTS_LIMIT = 6;

const idParamSchema = z.object({
  id: z.string().min(1),
});

interface PlayerBoardInternal {
  ready: boolean;
  ships: ShipPlacement[];
  /** Shots received ON this player's board (fired by the opponent) */
  shotsReceived: ShotRecord[];
}

interface InternalShotLogEntry {
  seq: number;
  shooter: 'p1' | 'p2';
  x: number;
  y: number;
  result: ShotResult;
}

interface InternalReaction {
  shooter: 'p1' | 'p2';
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
    shooter: 'p1' | 'p2';
    x: number;
    y: number;
    result: ShotResult;
  } | null;
  shotLog?: InternalShotLogEntry[];
  lastReaction?: InternalReaction | null;
  rematchMatchId?: string | null;
  wager?: string | null;
  wagerClaimed?: boolean;
  wagerCouponId?: string | null;
  streaks?: InternalStreaks;
  firstBattleshipSunkBy?: 'p1' | 'p2' | null;
}

function parseState(raw: string): BattleshipInternalState {
  const parsed = JSON.parse(raw) as BattleshipInternalState;
  return {
    ...parsed,
    rules: parsed.rules ?? 'classic',
    shotsLeftInTurn: parsed.shotsLeftInTurn ?? 1,
    shotLog: parsed.shotLog ?? [],
    lastReaction: parsed.lastReaction ?? null,
    rematchMatchId: parsed.rematchMatchId ?? null,
    wager: parsed.wager ?? null,
    wagerClaimed: parsed.wagerClaimed ?? false,
    wagerCouponId: parsed.wagerCouponId ?? null,
    streaks: parsed.streaks,
    firstBattleshipSunkBy: parsed.firstBattleshipSunkBy ?? null,
  };
}

function recordShotStats(
  state: BattleshipInternalState,
  shooter: 'p1' | 'p2',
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

function pickCouponIconForWager(title: string): CouponIcon {
  const lower = title.toLowerCase();
  if (lower.includes('кофе') || lower.includes('чай') || lower.includes('какао')) return 'Coffee';
  if (lower.includes('фильм') || lower.includes('кино') || lower.includes('сериал')) return 'Film';
  if (
    lower.includes('ужин') ||
    lower.includes('обед') ||
    lower.includes('завтрак') ||
    lower.includes('десерт') ||
    lower.includes('пицц') ||
    lower.includes('роллы') ||
    lower.includes('ед')
  ) {
    return 'Utensils';
  }
  if (lower.includes('массаж') || lower.includes('спа') || lower.includes('ванн')) {
    return 'Sparkles';
  }
  if (lower.includes('свидан') || lower.includes('объяти') || lower.includes('романт')) {
    return 'Heart';
  }
  return 'Gift';
}

function isBotMode(mode: string): mode is 'bot_easy' | 'bot_medium' | 'bot_hard' {
  return mode === 'bot_easy' || mode === 'bot_medium' || mode === 'bot_hard';
}

function botDifficultyForMode(mode: 'bot_easy' | 'bot_medium' | 'bot_hard') {
  if (mode === 'bot_hard') return 'hard' as const;
  if (mode === 'bot_medium') return 'medium' as const;
  return 'easy' as const;
}

function countUnshotCells(shots: readonly ShotRecord[]): number {
  return Math.max(0, BOARD_SIZE * BOARD_SIZE - shots.length);
}

function computeSalvoCount(
  shooterBoard: PlayerBoardInternal,
  targetBoard: PlayerBoardInternal,
): number {
  const alive = Math.max(1, countAliveShips(shooterBoard.ships, shooterBoard.shotsReceived));
  const availableTargets = countUnshotCells(targetBoard.shotsReceived);
  return Math.max(0, Math.min(alive, availableTargets));
}

function appendShotLog(
  state: BattleshipInternalState,
  shooter: 'p1' | 'p2',
  x: number,
  y: number,
  result: ShotResult,
): void {
  const log = state.shotLog ?? [];
  log.push({
    seq: state.moveCount,
    shooter,
    x,
    y,
    result,
  });
  state.shotLog =
    log.length > MAX_STORED_SHOT_LOG ? log.slice(log.length - MAX_STORED_SHOT_LOG) : log;
}

function getRole(row: GameMatchRow, userId: string): 'p1' | 'p2' | null {
  if (row.player1Id === userId) return 'p1';
  if (row.player2Id === userId) return 'p2';
  return null;
}

function opponentLabel(
  row: GameMatchRow,
  myRole: 'p1' | 'p2',
  usersById: Map<string, UserRow>,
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

function toSummaryDto(
  row: GameMatchRow,
  userId: string,
  state: BattleshipInternalState,
  usersById: Map<string, UserRow>,
): BattleshipMatchSummaryDto {
  const myRole = getRole(row, userId);
  if (!myRole) throw new HttpError(404, 'Матч не найден');

  const opp = opponentLabel(row, myRole, usersById);
  const winnerRole = (row.winnerRole as 'p1' | 'p2' | null) ?? null;
  const myInternal = myRole === 'p1' ? state.p1 : state.p2;
  const isMyTurn = row.status === 'playing' && row.turnPlayer === myRole;
  const rules: BattleshipRuleSet = state.rules ?? 'classic';

  return {
    id: row.id,
    mode: row.mode as BattleshipMode,
    rules,
    status: row.status as BattleshipStatus,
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
    wagerClaimed: Boolean(state.wagerClaimed),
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
  usersById: Map<string, UserRow>,
): BattleshipMatchStateDto {
  const myRole = getRole(row, userId);
  if (!myRole) throw new HttpError(404, 'Матч не найден');

  const state = parseState(row.stateJson);
  const myInternal = myRole === 'p1' ? state.p1 : state.p2;
  const oppInternal = myRole === 'p1' ? state.p2 : state.p1;
  const summary = toSummaryDto(row, userId, state, usersById);

  // CRITICAL: Only expose opponent ships that are completely sunk (or after match is finished)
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
          text: state.lastReaction.text,
          ts: state.lastReaction.ts,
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

function loadUsersMap(db: AppDb): Map<string, UserRow> {
  const all = db.select().from(users).all();
  return new Map(all.map((u) => [u.id, u]));
}

function insertNewMatch(
  db: AppDb,
  params: {
    userId: string;
    mode: BattleshipMode;
    rules: BattleshipRuleSet;
    wager?: string | null;
    timestamp: number;
  },
): GameMatchRow {
  const { userId, mode, rules, timestamp } = params;
  const isBot = isBotMode(mode);
  const cleanWager = !isBot && params.wager?.trim() ? params.wager.trim() : null;

  return db.transaction((tx) => {
    const id = generateId('bsm');
    let player2Id: string | null = null;

    if (!isBot) {
      const existingActivePvp = tx
        .select({ id: gameMatches.id })
        .from(gameMatches)
        .where(
          and(
            eq(gameMatches.gameId, GAME_ID),
            eq(gameMatches.mode, 'pvp'),
            inArray(gameMatches.status, ['setup', 'playing']),
          ),
        )
        .get();
      if (existingActivePvp) {
        throw new HttpError(409, 'Уже есть активная партия вдвоём — сначала завершите её');
      }

      const partner = tx.select().from(users).where(ne(users.id, userId)).get();
      if (!partner) {
        throw new HttpError(400, 'Для игры онлайн нужен второй зарегистрированный участник');
      }
      player2Id = partner.id;
    }

    const initialState: BattleshipInternalState = {
      p1: { ready: false, ships: [], shotsReceived: [] },
      p2: isBot
        ? { ready: true, ships: generateRandomFleet(), shotsReceived: [] }
        : { ready: false, ships: [], shotsReceived: [] },
      rules,
      shotsLeftInTurn: 1,
      moveCount: 0,
      lastShot: null,
      shotLog: [],
      lastReaction: null,
      rematchMatchId: null,
      wager: cleanWager,
      wagerClaimed: false,
      wagerCouponId: null,
      streaks: { p1Current: 0, p1Best: 0, p2Current: 0, p2Best: 0 },
      firstBattleshipSunkBy: null,
    };

    tx.insert(gameMatches)
      .values({
        id,
        gameId: GAME_ID,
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
      })
      .run();

    const created = tx.select().from(gameMatches).where(eq(gameMatches.id, id)).get();
    if (!created) throw new HttpError(500, 'Не удалось создать матч');
    return created;
  });
}

export function registerBattleshipRoutes(
  app: FastifyInstance,
  deps: { db: AppDb; env: AppEnv; hub?: RealtimeHub; push?: PushService; now: () => number },
): void {
  const { db, env, hub, push, now } = deps;
  const requireAuth = createRequireAuth(db, env, now);
  const REACTION_PUSH_COOLDOWN_MS = 15_000;
  const lastReactionPushByMatch = new Map<string, number>();

  app.get('/api/games/battleship/matches', { preHandler: requireAuth }, async (request) => {
    const userId = request.currentUser.id;
    const usersById = loadUsersMap(db);
    const partner = Array.from(usersById.values()).find((u) => u.id !== userId) ?? null;

    const rows = db
      .select()
      .from(gameMatches)
      .where(
        and(
          eq(gameMatches.gameId, GAME_ID),
          or(eq(gameMatches.player1Id, userId), eq(gameMatches.player2Id, userId)),
        ),
      )
      .orderBy(desc(gameMatches.updatedAt))
      .limit(100)
      .all();

    const activeMatches: BattleshipMatchSummaryDto[] = [];
    const recentMatches: BattleshipMatchSummaryDto[] = [];
    const stats: BattleshipStatsDto = {
      botWins: 0,
      botLosses: 0,
      pvpMyWins: 0,
      pvpPartnerWins: 0,
      myName: request.currentUser.name,
      partnerName: partner?.name ?? null,
      pvpCurrentStreak: null,
      bestAccuracyPercent: null,
      fastestWinMoves: null,
    };

    let pendingTurnsCount = 0;
    const pvpFinishedOutcomes: Array<'me' | 'partner'> = [];

    for (const row of rows) {
      const state = parseState(row.stateJson);
      const summary = toSummaryDto(row, userId, state, usersById);

      if (row.status === 'setup' || row.status === 'playing') {
        activeMatches.push(summary);
        if (summary.isMyTurn || summary.needsMySetup) {
          pendingTurnsCount += 1;
        }
      } else if (row.status === 'finished') {
        if (recentMatches.length < 10) {
          recentMatches.push(summary);
        }

        const myRole = summary.myRole;
        const oppBoard = myRole === 'p1' ? state.p2 : state.p1;
        const manualShots = oppBoard.shotsReceived.filter((s) => !s.auto);
        const hits = manualShots.filter((s) => s.result === 'hit' || s.result === 'sunk').length;

        if (manualShots.length >= 5) {
          const acc = Math.round((hits / manualShots.length) * 100);
          if (stats.bestAccuracyPercent === null || acc > stats.bestAccuracyPercent) {
            stats.bestAccuracyPercent = acc;
          }
        }

        if (summary.didIWin === true && hits >= 20) {
          // True victory (all 20 ship cells sunk, not early surrender)
          if (stats.fastestWinMoves === null || manualShots.length < stats.fastestWinMoves) {
            stats.fastestWinMoves = manualShots.length;
          }
        }

        if (row.mode === 'pvp') {
          if (summary.didIWin === true) {
            stats.pvpMyWins += 1;
            pvpFinishedOutcomes.push('me');
          } else if (summary.didIWin === false) {
            stats.pvpPartnerWins += 1;
            pvpFinishedOutcomes.push('partner');
          }
        } else {
          if (summary.didIWin === true) stats.botWins += 1;
          else if (summary.didIWin === false) stats.botLosses += 1;
        }
      }
    }

    if (pvpFinishedOutcomes.length > 0) {
      const leader = pvpFinishedOutcomes[0]!;
      let count = 0;
      for (const item of pvpFinishedOutcomes) {
        if (item === leader) count++;
        else break;
      }
      stats.pvpCurrentStreak = { by: leader, count };
    }

    const response: BattleshipListResponse = {
      activeMatches,
      recentMatches,
      stats,
      pendingTurnsCount,
    };
    return response;
  });

  app.post('/api/games/battleship/matches', { preHandler: requireAuth }, async (request, reply) => {
    const { mode, rules, wager } = createBattleshipMatchSchema.parse(request.body);
    const userId = request.currentUser.id;
    const timestamp = now();

    const created = insertNewMatch(db, { userId, mode, rules, wager, timestamp });
    const isBot = isBotMode(mode);
    const cleanWager = !isBot && wager.trim() ? wager.trim() : null;

    hub?.broadcastSync({
      entities: ['games'],
      actorId: userId,
      onlyUserId: isBot ? userId : undefined,
    });

    if (!isBot) {
      push?.notifyPartner({
        actorId: userId,
        category: 'games',
        title: 'Морской бой',
        body: cleanWager
          ? `${request.currentUser.name} приглашает в партию на желание: «${truncatePushText(cleanWager, 60)}»`
          : `${request.currentUser.name} приглашает в партию — расставь корабли`,
        url: '/games',
        tag: `game:battleship:${created.id}`,
      });
    }

    const usersById = loadUsersMap(db);
    return reply.code(201).send({
      match: sanitizeBattleshipStateForUser(created, userId, usersById),
    });
  });

  app.get('/api/games/battleship/matches/:id', { preHandler: requireAuth }, async (request) => {
    const { id } = idParamSchema.parse(request.params);
    const userId = request.currentUser.id;

    const row = db
      .select()
      .from(gameMatches)
      .where(and(eq(gameMatches.id, id), eq(gameMatches.gameId, GAME_ID)))
      .get();
    if (!row || !getRole(row, userId)) {
      throw new HttpError(404, 'Матч не найден');
    }

    const usersById = loadUsersMap(db);
    return {
      match: sanitizeBattleshipStateForUser(row, userId, usersById),
    };
  });

  app.post(
    '/api/games/battleship/matches/:id/fleet',
    { preHandler: requireAuth },
    async (request) => {
      const { id } = idParamSchema.parse(request.params);
      const { ships } = submitFleetSchema.parse(request.body);
      const userId = request.currentUser.id;
      const timestamp = now();

      const validation = validateFleetPlacement(ships);
      if (!validation.valid) {
        throw new HttpError(400, validation.error ?? 'Некорректная расстановка кораблей');
      }

      const updatedRow = db.transaction((tx) => {
        const row = tx
          .select()
          .from(gameMatches)
          .where(and(eq(gameMatches.id, id), eq(gameMatches.gameId, GAME_ID)))
          .get();
        if (!row) throw new HttpError(404, 'Матч не найден');

        const role = getRole(row, userId);
        if (!role) throw new HttpError(404, 'Матч не найден');
        if (row.status !== 'setup') {
          throw new HttpError(409, 'Расстановка кораблей уже завершена');
        }

        const state = parseState(row.stateJson);
        const myBoard = role === 'p1' ? state.p1 : state.p2;
        if (myBoard.ready) {
          throw new HttpError(409, 'Ваш флот уже подтверждён');
        }

        myBoard.ships = ships;
        myBoard.ready = true;

        const bothReady = state.p1.ready && state.p2.ready;
        const nextStatus: BattleshipStatus = bothReady ? 'playing' : 'setup';
        if (bothReady) {
          state.shotsLeftInTurn =
            state.rules === 'salvo' ? computeSalvoCount(state.p1, state.p2) : 1;
        }

        tx.update(gameMatches)
          .set({
            status: nextStatus,
            stateJson: JSON.stringify(state),
            updatedAt: timestamp,
          })
          .where(eq(gameMatches.id, id))
          .run();

        const next = tx.select().from(gameMatches).where(eq(gameMatches.id, id)).get();
        if (!next) throw new HttpError(500, 'Не удалось сохранить расстановку');
        return next;
      });

      hub?.broadcastSync({
        entities: ['games'],
        actorId: userId,
        onlyUserId: updatedRow.mode === 'pvp' ? undefined : userId,
      });

      if (updatedRow.mode === 'pvp') {
        const myRole = getRole(updatedRow, userId);
        if (updatedRow.status === 'playing' && updatedRow.turnPlayer !== myRole) {
          push?.notifyPartner({
            actorId: userId,
            category: 'games',
            title: 'Морской бой',
            body: `${request.currentUser.name} расставил(а) корабли — твой первый выстрел!`,
            url: '/games',
            tag: `game:battleship:${updatedRow.id}`,
          });
        } else if (updatedRow.status === 'setup') {
          push?.notifyPartner({
            actorId: userId,
            category: 'games',
            title: 'Морской бой',
            body: `${request.currentUser.name} готов(а) к бою — расставь корабли`,
            url: '/games',
            tag: `game:battleship:${updatedRow.id}`,
          });
        }
      }

      const usersById = loadUsersMap(db);
      return {
        match: sanitizeBattleshipStateForUser(updatedRow, userId, usersById),
      };
    },
  );

  app.post(
    '/api/games/battleship/matches/:id/shot',
    { preHandler: requireAuth },
    async (request) => {
      const { id } = idParamSchema.parse(request.params);
      const { x, y } = fireShotSchema.parse(request.body);
      const userId = request.currentUser.id;
      const timestamp = now();

      const { updatedRow, shotResult, botShots } = db.transaction((tx) => {
        const row = tx
          .select()
          .from(gameMatches)
          .where(and(eq(gameMatches.id, id), eq(gameMatches.gameId, GAME_ID)))
          .get();
        if (!row) throw new HttpError(404, 'Матч не найден');

        const role = getRole(row, userId);
        if (!role) throw new HttpError(404, 'Матч не найден');
        if (row.status !== 'playing') {
          throw new HttpError(409, 'Матч сейчас не в фазе боя');
        }
        if (row.turnPlayer !== role) {
          throw new HttpError(409, 'Сейчас ход соперника');
        }

        const state = parseState(row.stateJson);
        const rules: BattleshipRuleSet = state.rules ?? 'classic';
        const oppRole: 'p1' | 'p2' = role === 'p1' ? 'p2' : 'p1';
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
        let nextTurn: 'p1' | 'p2' = role;
        let winnerRole: 'p1' | 'p2' | null = null;
        let finishedAt: number | null = null;
        const collectedBotShots: Array<{ x: number; y: number; result: ShotResult }> = [];

        if (outcome.allSunk) {
          nextStatus = 'finished';
          winnerRole = role;
          finishedAt = timestamp;
          state.shotsLeftInTurn = 0;
        } else {
          let turnPasses = false;

          if (rules === 'salvo') {
            const left = Math.max(0, (state.shotsLeftInTurn ?? 1) - 1);
            const remainingTargets = countUnshotCells(targetBoard.shotsReceived);
            if (left > 0 && remainingTargets > 0) {
              state.shotsLeftInTurn = Math.min(left, remainingTargets);
              turnPasses = false;
            } else {
              turnPasses = true;
            }
          } else {
            // Classic rules: miss ends turn, hit/sunk keeps turn
            if (outcome.result === 'miss') {
              turnPasses = true;
            } else {
              state.shotsLeftInTurn = 1;
            }
          }

          if (turnPasses) {
            nextTurn = oppRole;
            state.shotsLeftInTurn =
              rules === 'salvo' ? computeSalvoCount(targetBoard, shooterBoard) : 1;

            // If playing vs bot, immediately run bot's turn/salvo server-side
            if (isBotMode(row.mode)) {
              const difficulty = botDifficultyForMode(row.mode);

              if (rules === 'salvo') {
                const salvoShots = computeSalvoCount(state.p2, state.p1);
                for (let i = 0; i < salvoShots && nextStatus === 'playing'; i++) {
                  if (countUnshotCells(state.p1.shotsReceived) === 0) break;
                  const remainingLengths = getRemainingShipLengths(
                    state.p1.ships,
                    state.p1.shotsReceived,
                  );
                  const pick = chooseBotShot(
                    state.p1.shotsReceived,
                    difficulty,
                    Math.random,
                    remainingLengths,
                  );
                  const botOutcome = resolveShot(
                    state.p1.ships,
                    state.p1.shotsReceived,
                    pick.x,
                    pick.y,
                  );
                  state.p1.shotsReceived = botOutcome.newShots;
                  state.moveCount += 1;
                  state.lastShot = {
                    shooter: 'p2',
                    x: pick.x,
                    y: pick.y,
                    result: botOutcome.result,
                  };
                  appendShotLog(state, 'p2', pick.x, pick.y, botOutcome.result);
                  recordShotStats(
                    state,
                    'p2',
                    botOutcome.result,
                    botOutcome.sunkShip?.length ?? null,
                  );
                  collectedBotShots.push({ x: pick.x, y: pick.y, result: botOutcome.result });

                  if (botOutcome.allSunk) {
                    nextStatus = 'finished';
                    winnerRole = 'p2';
                    finishedAt = timestamp;
                    state.shotsLeftInTurn = 0;
                    break;
                  }
                }
                if (nextStatus === 'playing') {
                  nextTurn = 'p1';
                  state.shotsLeftInTurn = computeSalvoCount(state.p1, state.p2);
                }
              } else {
                let botKeepsTurn = true;
                let guard = 0;

                while (botKeepsTurn && nextStatus === 'playing' && guard < 100) {
                  guard++;
                  if (countUnshotCells(state.p1.shotsReceived) === 0) {
                    botKeepsTurn = false;
                    break;
                  }
                  const remainingLengths = getRemainingShipLengths(
                    state.p1.ships,
                    state.p1.shotsReceived,
                  );
                  const pick = chooseBotShot(
                    state.p1.shotsReceived,
                    difficulty,
                    Math.random,
                    remainingLengths,
                  );
                  const botOutcome = resolveShot(
                    state.p1.ships,
                    state.p1.shotsReceived,
                    pick.x,
                    pick.y,
                  );
                  state.p1.shotsReceived = botOutcome.newShots;
                  state.moveCount += 1;
                  state.lastShot = {
                    shooter: 'p2',
                    x: pick.x,
                    y: pick.y,
                    result: botOutcome.result,
                  };
                  appendShotLog(state, 'p2', pick.x, pick.y, botOutcome.result);
                  recordShotStats(
                    state,
                    'p2',
                    botOutcome.result,
                    botOutcome.sunkShip?.length ?? null,
                  );
                  collectedBotShots.push({ x: pick.x, y: pick.y, result: botOutcome.result });

                  if (botOutcome.allSunk) {
                    nextStatus = 'finished';
                    winnerRole = 'p2';
                    finishedAt = timestamp;
                    state.shotsLeftInTurn = 0;
                    botKeepsTurn = false;
                  } else if (botOutcome.result === 'miss') {
                    nextTurn = 'p1';
                    state.shotsLeftInTurn = 1;
                    botKeepsTurn = false;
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
        }

        tx.update(gameMatches)
          .set({
            status: nextStatus,
            turnPlayer: nextTurn,
            winnerRole,
            stateJson: JSON.stringify(state),
            updatedAt: timestamp,
            finishedAt,
          })
          .where(eq(gameMatches.id, id))
          .run();

        const next = tx.select().from(gameMatches).where(eq(gameMatches.id, id)).get();
        if (!next) throw new HttpError(500, 'Не удалось сохранить ход');

        return {
          updatedRow: next,
          shotResult: outcome.result,
          botShots: collectedBotShots,
        };
      });

      hub?.broadcastSync({
        entities: ['games'],
        actorId: userId,
        onlyUserId: updatedRow.mode === 'pvp' ? undefined : userId,
      });

      if (updatedRow.mode === 'pvp') {
        const myRole = getRole(updatedRow, userId);
        if (updatedRow.status === 'finished') {
          push?.notifyPartner({
            actorId: userId,
            category: 'games',
            title: 'Морской бой',
            body: `${request.currentUser.name} завершил(а) бой — посмотри результат`,
            url: '/games',
            tag: `game:battleship:${updatedRow.id}`,
          });
        } else if (updatedRow.turnPlayer !== myRole) {
          push?.notifyPartner({
            actorId: userId,
            category: 'games',
            title: 'Морской бой',
            body: `${request.currentUser.name} сделал(а) ход — твоя очередь`,
            url: '/games',
            tag: `game:battleship:${updatedRow.id}`,
          });
        }
      }

      const usersById = loadUsersMap(db);
      return {
        result: shotResult,
        botShots,
        match: sanitizeBattleshipStateForUser(updatedRow, userId, usersById),
      };
    },
  );

  app.post(
    '/api/games/battleship/matches/:id/reaction',
    { preHandler: requireAuth },
    async (request) => {
      const { id } = idParamSchema.parse(request.params);
      const { text } = sendReactionSchema.parse(request.body);
      const userId = request.currentUser.id;
      const timestamp = now();

      const updatedRow = db.transaction((tx) => {
        const row = tx
          .select()
          .from(gameMatches)
          .where(and(eq(gameMatches.id, id), eq(gameMatches.gameId, GAME_ID)))
          .get();
        if (!row) throw new HttpError(404, 'Матч не найден');

        const role = getRole(row, userId);
        if (!role) throw new HttpError(404, 'Матч не найден');

        const state = parseState(row.stateJson);
        state.lastReaction = { shooter: role, text, ts: timestamp };

        tx.update(gameMatches)
          .set({
            stateJson: JSON.stringify(state),
            updatedAt: timestamp,
          })
          .where(eq(gameMatches.id, id))
          .run();

        const next = tx.select().from(gameMatches).where(eq(gameMatches.id, id)).get();
        if (!next) throw new HttpError(500, 'Не удалось отправить реакцию');
        return next;
      });

      hub?.broadcastSync({
        entities: ['games'],
        actorId: userId,
        onlyUserId: updatedRow.mode === 'pvp' ? undefined : userId,
      });

      if (updatedRow.mode === 'pvp') {
        const lastPushTs = lastReactionPushByMatch.get(updatedRow.id) ?? 0;
        if (timestamp - lastPushTs >= REACTION_PUSH_COOLDOWN_MS) {
          if (lastReactionPushByMatch.size > 200) {
            lastReactionPushByMatch.clear();
          }
          lastReactionPushByMatch.set(updatedRow.id, timestamp);
          push?.notifyPartner({
            actorId: userId,
            category: 'games',
            title: 'Морской бой',
            body: `${request.currentUser.name}: «${truncatePushText(text, 80)}»`,
            url: '/games',
            tag: `game:battleship:reaction:${updatedRow.id}`,
          });
        }
      }

      const usersById = loadUsersMap(db);
      return {
        match: sanitizeBattleshipStateForUser(updatedRow, userId, usersById),
      };
    },
  );

  app.post(
    '/api/games/battleship/matches/:id/rematch',
    { preHandler: requireAuth },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const userId = request.currentUser.id;
      const timestamp = now();

      const row = db
        .select()
        .from(gameMatches)
        .where(and(eq(gameMatches.id, id), eq(gameMatches.gameId, GAME_ID)))
        .get();
      if (!row || !getRole(row, userId)) {
        throw new HttpError(404, 'Матч не найден');
      }
      if (row.status !== 'finished' && row.status !== 'abandoned') {
        throw new HttpError(409, 'Реванш доступен только после завершения партии');
      }

      const oldState = parseState(row.stateJson);
      const usersById = loadUsersMap(db);

      // Idempotent: if partner already started a rematch, return that match
      if (oldState.rematchMatchId) {
        const existing = db
          .select()
          .from(gameMatches)
          .where(eq(gameMatches.id, oldState.rematchMatchId))
          .get();
        if (existing && getRole(existing, userId)) {
          return reply.code(200).send({
            match: sanitizeBattleshipStateForUser(existing, userId, usersById),
          });
        }
      }

      const created = insertNewMatch(db, {
        userId,
        mode: row.mode as BattleshipMode,
        rules: oldState.rules ?? 'classic',
        timestamp,
      });

      oldState.rematchMatchId = created.id;
      db.update(gameMatches)
        .set({
          stateJson: JSON.stringify(oldState),
          updatedAt: timestamp,
        })
        .where(eq(gameMatches.id, row.id))
        .run();

      hub?.broadcastSync({
        entities: ['games'],
        actorId: userId,
        onlyUserId: row.mode === 'pvp' ? undefined : userId,
      });

      if (row.mode === 'pvp') {
        push?.notifyPartner({
          actorId: userId,
          category: 'games',
          title: 'Морской бой',
          body: `${request.currentUser.name} предлагает реванш!`,
          url: '/games',
          tag: `game:battleship:${created.id}`,
        });
      }

      return reply.code(201).send({
        match: sanitizeBattleshipStateForUser(created, userId, usersById),
      });
    },
  );

  app.post(
    '/api/games/battleship/matches/:id/surrender',
    { preHandler: requireAuth },
    async (request) => {
      const { id } = idParamSchema.parse(request.params);
      const userId = request.currentUser.id;
      const timestamp = now();

      const updatedRow = db.transaction((tx) => {
        const row = tx
          .select()
          .from(gameMatches)
          .where(and(eq(gameMatches.id, id), eq(gameMatches.gameId, GAME_ID)))
          .get();
        if (!row) throw new HttpError(404, 'Матч не найден');

        const role = getRole(row, userId);
        if (!role) throw new HttpError(404, 'Матч не найден');
        if (row.status === 'finished' || row.status === 'abandoned') {
          return row;
        }

        const oppRole: 'p1' | 'p2' = role === 'p1' ? 'p2' : 'p1';
        const nextStatus: BattleshipStatus = row.status === 'playing' ? 'finished' : 'abandoned';
        const winnerRole = row.status === 'playing' ? oppRole : null;

        tx.update(gameMatches)
          .set({
            status: nextStatus,
            winnerRole,
            updatedAt: timestamp,
            finishedAt: timestamp,
          })
          .where(eq(gameMatches.id, id))
          .run();

        const next = tx.select().from(gameMatches).where(eq(gameMatches.id, id)).get();
        if (!next) throw new HttpError(500, 'Не удалось завершить матч');
        return next;
      });

      hub?.broadcastSync({
        entities: ['games'],
        actorId: userId,
        onlyUserId: updatedRow.mode === 'pvp' ? undefined : userId,
      });

      const usersById = loadUsersMap(db);
      return {
        match: sanitizeBattleshipStateForUser(updatedRow, userId, usersById),
      };
    },
  );

  app.post(
    '/api/games/battleship/matches/:id/claim-wager',
    { preHandler: requireAuth },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const userId = request.currentUser.id;
      const timestamp = now();

      const { updatedRow, couponId, wagerTitle } = db.transaction((tx) => {
        const row = tx
          .select()
          .from(gameMatches)
          .where(and(eq(gameMatches.id, id), eq(gameMatches.gameId, GAME_ID)))
          .get();
        if (!row) throw new HttpError(404, 'Матч не найден');

        const role = getRole(row, userId);
        if (!role) throw new HttpError(404, 'Матч не найден');
        if (row.mode !== 'pvp') {
          throw new HttpError(400, 'Желания доступны только в партиях вдвоём');
        }
        if (row.status !== 'finished') {
          throw new HttpError(409, 'Забрать желание можно только после победы в партии');
        }
        if (row.winnerRole !== role) {
          throw new HttpError(403, 'Забрать купон может только победитель партии');
        }

        const state = parseState(row.stateJson);
        const title = state.wager?.trim() ?? '';
        if (!title) {
          throw new HttpError(400, 'В этой партии ставка не задана');
        }
        if (state.wagerClaimed) {
          throw new HttpError(409, 'Купон за эту партию уже получен');
        }

        const loserId = role === 'p1' ? row.player2Id : row.player1Id;
        if (!loserId) {
          throw new HttpError(400, 'Не удалось определить соперника');
        }

        const newCouponId = generateId('cpn');
        tx.insert(coupons)
          .values({
            id: newCouponId,
            title,
            description: 'Выигрыш в «Морском бое»',
            icon: pickCouponIconForWager(title),
            fromUserId: loserId,
            toUserId: userId,
            status: 'active',
            redeemedAt: null,
            fulfilledAt: null,
            createdAt: timestamp,
            updatedAt: timestamp,
          })
          .run();

        state.wagerClaimed = true;
        state.wagerCouponId = newCouponId;

        tx.update(gameMatches)
          .set({
            stateJson: JSON.stringify(state),
            updatedAt: timestamp,
          })
          .where(eq(gameMatches.id, id))
          .run();

        const next = tx.select().from(gameMatches).where(eq(gameMatches.id, id)).get();
        if (!next) throw new HttpError(500, 'Не удалось обновить матч');
        return { updatedRow: next, couponId: newCouponId, wagerTitle: title };
      });

      hub?.broadcastSync({
        entities: ['games', 'together'],
        actorId: userId,
      });

      push?.notifyPartner({
        actorId: userId,
        category: 'notesAndCoupons',
        title: 'Купон за победу в «Морском бое»',
        body: `${request.currentUser.name} забрал(а) желание: «${truncatePushText(wagerTitle, 70)}»`,
        url: '/together?tab=coupons',
        tag: `coupon:${couponId}`,
      });

      const usersById = loadUsersMap(db);
      return reply.code(201).send({
        couponId,
        match: sanitizeBattleshipStateForUser(updatedRow, userId, usersById),
      });
    },
  );
}
