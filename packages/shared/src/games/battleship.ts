import { z } from 'zod';

export const BOARD_SIZE = 10;
export const COL_LABELS = ['А', 'Б', 'В', 'Г', 'Д', 'Е', 'Ж', 'З', 'И', 'К'] as const;

/** Classic Russian Battleship 10×10 fleet: 1×4, 2×3, 3×2, 4×1 (20 cells total) */
export const FLEET_SIZES = [4, 3, 3, 2, 2, 2, 1, 1, 1, 1] as const;

export const BATTLESHIP_QUICK_PHRASES = [
  'Красивый выстрел!',
  'Почти!',
  'Твой ход',
  'Хорошая игра!',
] as const;

export const BATTLESHIP_WAGER_PRESETS = [
  'Кофе в постель',
  'Массаж 15 минут',
  'Выбирает фильм на вечер',
  'Готовит ужин',
  'Десерт за счёт проигравшего',
] as const;

export const battleshipModeSchema = z.enum(['bot_easy', 'bot_medium', 'bot_hard', 'pvp']);
export type BattleshipMode = z.infer<typeof battleshipModeSchema>;

export const battleshipRuleSetSchema = z.enum(['classic', 'salvo']);
export type BattleshipRuleSet = z.infer<typeof battleshipRuleSetSchema>;

export const battleshipStatusSchema = z.enum(['setup', 'playing', 'finished', 'abandoned']);
export type BattleshipStatus = z.infer<typeof battleshipStatusSchema>;

export const orientationSchema = z.enum(['h', 'v']);
export type ShipOrientation = z.infer<typeof orientationSchema>;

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
export type Coord = z.infer<typeof coordSchema>;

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
export type ShipPlacement = z.infer<typeof shipPlacementSchema>;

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

export type ShotResult = 'miss' | 'hit' | 'sunk';

export interface ShotRecord {
  x: number;
  y: number;
  result: ShotResult;
  auto?: boolean;
}

export interface FleetTierStatus {
  length: number;
  total: number;
  alive: number;
}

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

// ---- Pure Game Engine Helpers ----

export function coordKey(x: number, y: number): string {
  return `${x},${y}`;
}

export function formatCoord(x: number, y: number): string {
  const col = COL_LABELS[x] ?? '?';
  return `${col}${y + 1}`;
}

export function getShipCells(ship: ShipPlacement): Coord[] {
  const cells: Coord[] = [];
  for (let i = 0; i < ship.length; i++) {
    cells.push({
      x: ship.orientation === 'h' ? ship.x + i : ship.x,
      y: ship.orientation === 'v' ? ship.y + i : ship.y,
    });
  }
  return cells;
}

export function getShipHaloCells(ship: ShipPlacement): Coord[] {
  const shipCells = getShipCells(ship);
  const shipSet = new Set(shipCells.map((c) => coordKey(c.x, c.y)));
  const halo = new Map<string, Coord>();

  for (const cell of shipCells) {
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const nx = cell.x + dx;
        const ny = cell.y + dy;
        if (nx < 0 || nx >= BOARD_SIZE || ny < 0 || ny >= BOARD_SIZE) continue;
        const k = coordKey(nx, ny);
        if (!shipSet.has(k) && !halo.has(k)) {
          halo.set(k, { x: nx, y: ny });
        }
      }
    }
  }

  return Array.from(halo.values());
}

/**
 * Checks whether a single candidate ship can be placed alongside existing ships
 * without going out of bounds, overlapping, or touching diagonally.
 */
export function canPlaceShip(
  existingShips: readonly ShipPlacement[],
  candidate: ShipPlacement,
): boolean {
  const cells = getShipCells(candidate);
  for (const c of cells) {
    if (c.x < 0 || c.x >= BOARD_SIZE || c.y < 0 || c.y >= BOARD_SIZE) {
      return false;
    }
  }

  const forbidden = new Set<string>();
  for (const ship of existingShips) {
    if (ship.id === candidate.id) continue;
    for (const c of getShipCells(ship)) {
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          const nx = c.x + dx;
          const ny = c.y + dy;
          if (nx >= 0 && nx < BOARD_SIZE && ny >= 0 && ny < BOARD_SIZE) {
            forbidden.add(coordKey(nx, ny));
          }
        }
      }
    }
  }

  for (const c of cells) {
    if (forbidden.has(coordKey(c.x, c.y))) {
      return false;
    }
  }

  return true;
}

export interface FleetValidationResult {
  valid: boolean;
  error?: string;
}

export function validateFleetPlacement(ships: readonly ShipPlacement[]): FleetValidationResult {
  if (ships.length !== FLEET_SIZES.length) {
    return { valid: false, error: `Нужно расставить ровно ${FLEET_SIZES.length} кораблей` };
  }

  const expected = [...FLEET_SIZES].sort((a, b) => b - a);
  const actual = ships.map((s) => s.length).sort((a, b) => b - a);
  for (let i = 0; i < expected.length; i++) {
    if (expected[i] !== actual[i]) {
      return {
        valid: false,
        error: 'Неверный состав флота (нужны 1×4, 2×3, 3×2, 4×1)',
      };
    }
  }

  const seenIds = new Set<string>();
  const placed: ShipPlacement[] = [];
  for (const ship of ships) {
    if (seenIds.has(ship.id)) {
      return { valid: false, error: 'Дублирующийся идентификатор корабля' };
    }
    seenIds.add(ship.id);
    if (!canPlaceShip(placed, ship)) {
      return {
        valid: false,
        error: 'Корабли не должны выходить за поле, пересекаться или касаться углами',
      };
    }
    placed.push(ship);
  }

  return { valid: true };
}

export function generateRandomFleet(rng: () => number = Math.random): ShipPlacement[] {
  for (let attempt = 0; attempt < 200; attempt++) {
    const placed: ShipPlacement[] = [];
    let ok = true;

    for (let idx = 0; idx < FLEET_SIZES.length; idx++) {
      const length = FLEET_SIZES[idx]!;
      const candidates: ShipPlacement[] = [];
      const orientations: ShipOrientation[] = length === 1 ? ['h'] : ['h', 'v'];

      for (const orientation of orientations) {
        const maxX = orientation === 'h' ? BOARD_SIZE - length : BOARD_SIZE - 1;
        const maxY = orientation === 'v' ? BOARD_SIZE - length : BOARD_SIZE - 1;
        for (let y = 0; y <= maxY; y++) {
          for (let x = 0; x <= maxX; x++) {
            const candidate: ShipPlacement = {
              id: `s${idx + 1}`,
              x,
              y,
              length,
              orientation,
            };
            if (canPlaceShip(placed, candidate)) {
              candidates.push(candidate);
            }
          }
        }
      }

      if (candidates.length === 0) {
        ok = false;
        break;
      }

      const pick = candidates[Math.floor(rng() * candidates.length)]!;
      placed.push(pick);
    }

    if (ok) return placed;
  }

  throw new Error('Failed to generate valid Battleship fleet');
}

/**
 * Generates a valid tactical "edge" fleet preset:
 * large ships (4, 3, 2) strongly hug the outer perimeter, while 1-cell ships scatter freely.
 */
export function generateEdgeFleet(rng: () => number = Math.random): ShipPlacement[] {
  for (let attempt = 0; attempt < 200; attempt++) {
    const placed: ShipPlacement[] = [];
    let ok = true;

    for (let idx = 0; idx < FLEET_SIZES.length; idx++) {
      const length = FLEET_SIZES[idx]!;
      const edgeCandidates: ShipPlacement[] = [];
      const allCandidates: ShipPlacement[] = [];
      const orientations: ShipOrientation[] = length === 1 ? ['h'] : ['h', 'v'];

      for (const orientation of orientations) {
        const maxX = orientation === 'h' ? BOARD_SIZE - length : BOARD_SIZE - 1;
        const maxY = orientation === 'v' ? BOARD_SIZE - length : BOARD_SIZE - 1;
        for (let y = 0; y <= maxY; y++) {
          for (let x = 0; x <= maxX; x++) {
            const candidate: ShipPlacement = {
              id: `s${idx + 1}`,
              x,
              y,
              length,
              orientation,
            };
            if (!canPlaceShip(placed, candidate)) continue;
            allCandidates.push(candidate);
            const cells = getShipCells(candidate);
            const onEdge = cells.every(
              (c) => c.x === 0 || c.x === BOARD_SIZE - 1 || c.y === 0 || c.y === BOARD_SIZE - 1,
            );
            if (onEdge) {
              edgeCandidates.push(candidate);
            }
          }
        }
      }

      const pool = length >= 2 && edgeCandidates.length > 0 ? edgeCandidates : allCandidates;
      if (pool.length === 0) {
        ok = false;
        break;
      }

      const pick = pool[Math.floor(rng() * pool.length)]!;
      placed.push(pick);
    }

    if (ok) return placed;
  }

  return generateRandomFleet(rng);
}

export function isShipSunk(ship: ShipPlacement, shots: readonly ShotRecord[]): boolean {
  const hitSet = new Set(
    shots.filter((s) => s.result === 'hit' || s.result === 'sunk').map((s) => coordKey(s.x, s.y)),
  );
  return getShipCells(ship).every((c) => hitSet.has(coordKey(c.x, c.y)));
}

export function countAliveShips(
  ships: readonly ShipPlacement[],
  shots: readonly ShotRecord[],
): number {
  let alive = 0;
  for (const ship of ships) {
    if (!isShipSunk(ship, shots)) alive++;
  }
  return alive;
}

const STANDARD_TIERS: ReadonlyArray<{ length: number; total: number }> = [
  { length: 4, total: 1 },
  { length: 3, total: 2 },
  { length: 2, total: 3 },
  { length: 1, total: 4 },
];

export function getFleetTierCounts(
  ships: readonly ShipPlacement[],
  shots: readonly ShotRecord[],
): FleetTierStatus[] {
  const sunkByLen = new Map<number, number>();
  for (const ship of ships) {
    if (isShipSunk(ship, shots)) {
      sunkByLen.set(ship.length, (sunkByLen.get(ship.length) ?? 0) + 1);
    }
  }
  return STANDARD_TIERS.map((tier) => ({
    length: tier.length,
    total: tier.total,
    alive: Math.max(0, tier.total - (sunkByLen.get(tier.length) ?? 0)),
  }));
}

/**
 * Returns remaining unsunk ship lengths derived purely from already-sunk ships.
 * Safe to pass to the hard AI because it uses zero hidden ship coordinates.
 */
export function getRemainingShipLengths(
  ships: readonly ShipPlacement[],
  shots: readonly ShotRecord[],
): number[] {
  const tiers = getFleetTierCounts(ships, shots);
  const lengths: number[] = [];
  for (const tier of tiers) {
    for (let i = 0; i < tier.alive; i++) {
      lengths.push(tier.length);
    }
  }
  return lengths;
}

export interface ResolveShotOutcome {
  result: ShotResult;
  sunkShip: ShipPlacement | null;
  newShots: ShotRecord[];
  allSunk: boolean;
}

/**
 * Purely resolves firing at (x, y) against `defenderShips` given `existingShots`.
 * Throws if (x, y) is out of bounds or already shot.
 */
export function resolveShot(
  defenderShips: readonly ShipPlacement[],
  existingShots: readonly ShotRecord[],
  x: number,
  y: number,
): ResolveShotOutcome {
  if (x < 0 || x >= BOARD_SIZE || y < 0 || y >= BOARD_SIZE) {
    throw new Error('Координаты выстрела вне поля');
  }

  const shotSet = new Set(existingShots.map((s) => coordKey(s.x, s.y)));
  if (shotSet.has(coordKey(x, y))) {
    throw new Error('В эту клетку уже стреляли');
  }

  let hitShip: ShipPlacement | null = null;
  for (const ship of defenderShips) {
    if (getShipCells(ship).some((c) => c.x === x && c.y === y)) {
      hitShip = ship;
      break;
    }
  }

  if (!hitShip) {
    const record: ShotRecord = { x, y, result: 'miss' };
    return {
      result: 'miss',
      sunkShip: null,
      newShots: [...existingShots, record],
      allSunk: false,
    };
  }

  const tentativeShots: ShotRecord[] = [...existingShots, { x, y, result: 'hit' }];
  const sunk = isShipSunk(hitShip, tentativeShots);

  if (!sunk) {
    return {
      result: 'hit',
      sunkShip: null,
      newShots: tentativeShots,
      allSunk: false,
    };
  }

  // Upgrade all cells of this ship to 'sunk' and auto-mark halo cells as 'miss'
  const shipCellKeys = new Set(getShipCells(hitShip).map((c) => coordKey(c.x, c.y)));
  const upgraded: ShotRecord[] = tentativeShots.map((s) =>
    shipCellKeys.has(coordKey(s.x, s.y)) ? { ...s, result: 'sunk' as const } : s,
  );

  const updatedKeys = new Set(upgraded.map((s) => coordKey(s.x, s.y)));
  for (const haloCell of getShipHaloCells(hitShip)) {
    const k = coordKey(haloCell.x, haloCell.y);
    if (!updatedKeys.has(k)) {
      upgraded.push({ x: haloCell.x, y: haloCell.y, result: 'miss', auto: true });
      updatedKeys.add(k);
    }
  }

  const allSunk = countAliveShips(defenderShips, upgraded) === 0;
  return {
    result: 'sunk',
    sunkShip: hitShip,
    newShots: upgraded,
    allSunk,
  };
}

/**
 * Probability-density heatmap AI for 'hard' difficulty.
 * Strictly fair: only uses `shotsTaken` and public `remainingLengths` (no ship coords).
 */
function chooseHardBotShot(
  shotsTaken: readonly ShotRecord[],
  unshotAll: readonly Coord[],
  remainingLengths: readonly number[],
  rng: () => number,
): Coord {
  const blocked = new Set<string>();
  const woundedKeys = new Set<string>();
  for (const s of shotsTaken) {
    const k = coordKey(s.x, s.y);
    if (s.result === 'hit') {
      woundedKeys.add(k);
    } else {
      // Both 'miss' and 'sunk' cells cannot be occupied by an alive ship
      blocked.add(k);
    }
  }

  const lengthsToScore = remainingLengths.length > 0 ? remainingLengths : [...FLEET_SIZES];
  const weights = new Map<string, number>();

  // Target mode: when there are wounded ('hit') cells, score only placements covering them
  if (woundedKeys.size > 0) {
    const uniqueLengths = Array.from(new Set(lengthsToScore)).filter((l) => l >= 2);
    const searchLengths = uniqueLengths.length > 0 ? uniqueLengths : [2, 3, 4];

    for (const length of searchLengths) {
      const multiplicity = lengthsToScore.filter((l) => l === length).length || 1;
      for (const orientation of ['h', 'v'] as const) {
        const maxX = orientation === 'h' ? BOARD_SIZE - length : BOARD_SIZE - 1;
        const maxY = orientation === 'v' ? BOARD_SIZE - length : BOARD_SIZE - 1;
        for (let y = 0; y <= maxY; y++) {
          for (let x = 0; x <= maxX; x++) {
            const cells: Coord[] = [];
            let valid = true;
            let hitOverlap = 0;
            for (let i = 0; i < length; i++) {
              const cx = orientation === 'h' ? x + i : x;
              const cy = orientation === 'v' ? y + i : y;
              const ck = coordKey(cx, cy);
              if (blocked.has(ck)) {
                valid = false;
                break;
              }
              if (woundedKeys.has(ck)) hitOverlap++;
              cells.push({ x: cx, y: cy });
            }
            if (!valid || hitOverlap === 0) continue;
            // Strongly prefer placements covering multiple wounded cells along the same axis
            const score = multiplicity * hitOverlap * hitOverlap;
            for (const c of cells) {
              const ck = coordKey(c.x, c.y);
              if (!woundedKeys.has(ck) && !blocked.has(ck)) {
                weights.set(ck, (weights.get(ck) ?? 0) + score);
              }
            }
          }
        }
      }
    }

    if (weights.size > 0) {
      let maxWeight = -1;
      let best: Coord[] = [];
      for (const c of unshotAll) {
        const w = weights.get(coordKey(c.x, c.y)) ?? 0;
        if (w > maxWeight) {
          maxWeight = w;
          best = [c];
        } else if (w === maxWeight) {
          best.push(c);
        }
      }
      if (best.length > 0 && maxWeight > 0) {
        return best[Math.floor(rng() * best.length)]!;
      }
    }
  }

  // Hunt mode: compute probability density across all valid placements of remaining ships
  for (const length of lengthsToScore) {
    const orientations: ShipOrientation[] = length === 1 ? ['h'] : ['h', 'v'];
    for (const orientation of orientations) {
      const maxX = orientation === 'h' ? BOARD_SIZE - length : BOARD_SIZE - 1;
      const maxY = orientation === 'v' ? BOARD_SIZE - length : BOARD_SIZE - 1;
      for (let y = 0; y <= maxY; y++) {
        for (let x = 0; x <= maxX; x++) {
          const cells: Coord[] = [];
          let valid = true;
          for (let i = 0; i < length; i++) {
            const cx = orientation === 'h' ? x + i : x;
            const cy = orientation === 'v' ? y + i : y;
            const ck = coordKey(cx, cy);
            if (blocked.has(ck) || woundedKeys.has(ck)) {
              valid = false;
              break;
            }
            cells.push({ x: cx, y: cy });
          }
          if (!valid) continue;
          // Slightly boost larger ships so the bot hunts 4/3-cell ships aggressively
          const weight = length;
          for (const c of cells) {
            const ck = coordKey(c.x, c.y);
            weights.set(ck, (weights.get(ck) ?? 0) + weight);
          }
        }
      }
    }
  }

  let maxWeight = -1;
  let best: Coord[] = [];
  for (const c of unshotAll) {
    const w = weights.get(coordKey(c.x, c.y)) ?? 0;
    if (w > maxWeight) {
      maxWeight = w;
      best = [c];
    } else if (w === maxWeight) {
      best.push(c);
    }
  }

  const pool = best.length > 0 ? best : unshotAll;
  return pool[Math.floor(rng() * pool.length)]!;
}

/**
 * Bot shot selection (strictly fair: only inspects `shotsTaken` and public remaining ship lengths,
 * NEVER peeks at opponent ships!).
 * - 'easy': uniform random among unshot cells
 * - 'medium': finishes wounded ships along their detected axis, otherwise hunts with checkerboard parity
 * - 'hard': probability-density heatmap over remaining ship lengths
 */
export function chooseBotShot(
  shotsTaken: readonly ShotRecord[],
  difficulty: 'easy' | 'medium' | 'hard',
  rng: () => number = Math.random,
  remainingLengths?: readonly number[],
): Coord {
  const shotSet = new Set(shotsTaken.map((s) => coordKey(s.x, s.y)));

  const unshotAll: Coord[] = [];
  for (let y = 0; y < BOARD_SIZE; y++) {
    for (let x = 0; x < BOARD_SIZE; x++) {
      if (!shotSet.has(coordKey(x, y))) {
        unshotAll.push({ x, y });
      }
    }
  }

  if (unshotAll.length === 0) {
    throw new Error('Нет доступных клеток для выстрела');
  }

  if (difficulty === 'easy') {
    return unshotAll[Math.floor(rng() * unshotAll.length)]!;
  }

  if (difficulty === 'hard') {
    return chooseHardBotShot(shotsTaken, unshotAll, remainingLengths ?? FLEET_SIZES, rng);
  }

  // Medium AI: check for unsunk hits (result === 'hit', since sunk ships are upgraded to 'sunk')
  const wounded = shotsTaken.filter((s) => s.result === 'hit');
  if (wounded.length > 0) {
    const candidates: Coord[] = [];
    const addIfUnshot = (x: number, y: number) => {
      if (x < 0 || x >= BOARD_SIZE || y < 0 || y >= BOARD_SIZE) return;
      if (!shotSet.has(coordKey(x, y))) {
        if (!candidates.some((c) => c.x === x && c.y === y)) {
          candidates.push({ x, y });
        }
      }
    };

    if (wounded.length >= 2) {
      const sameRow = wounded.every((w) => w.y === wounded[0]!.y);
      const sameCol = wounded.every((w) => w.x === wounded[0]!.x);

      if (sameRow) {
        const y = wounded[0]!.y;
        const xs = wounded.map((w) => w.x);
        addIfUnshot(Math.min(...xs) - 1, y);
        addIfUnshot(Math.max(...xs) + 1, y);
      } else if (sameCol) {
        const x = wounded[0]!.x;
        const ys = wounded.map((w) => w.y);
        addIfUnshot(x, Math.min(...ys) - 1);
        addIfUnshot(x, Math.max(...ys) + 1);
      }
    }

    if (candidates.length === 0) {
      for (const w of wounded) {
        addIfUnshot(w.x + 1, w.y);
        addIfUnshot(w.x - 1, w.y);
        addIfUnshot(w.x, w.y + 1);
        addIfUnshot(w.x, w.y - 1);
      }
    }

    if (candidates.length > 0) {
      return candidates[Math.floor(rng() * candidates.length)]!;
    }
  }

  // Hunt mode: checkerboard parity first for efficiency against multi-cell ships
  const parity = unshotAll.filter((c) => (c.x + c.y) % 2 === 0);
  const pool = parity.length > 0 ? parity : unshotAll;
  return pool[Math.floor(rng() * pool.length)]!;
}
