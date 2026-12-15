import { z } from 'zod';

export const BOARD_SIZE = 10;
/** Classic Russian Battleship 10×10 fleet: 1×4, 2×3, 3×2, 4×1 (20 cells total) */
export const FLEET_SIZES = [4, 3, 3, 2, 2, 2, 1, 1, 1, 1] as const;

export const battleshipModeSchema = z.enum(['bot_easy', 'bot_medium', 'pvp']);
export type BattleshipMode = z.infer<typeof battleshipModeSchema>;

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
});

export const fireShotSchema = coordSchema;

export type ShotResult = 'miss' | 'hit' | 'sunk';

export interface ShotRecord {
  x: number;
  y: number;
  result: ShotResult;
  auto?: boolean;
}

export interface BattleshipMatchSummaryDto {
  id: string;
  mode: BattleshipMode;
  status: BattleshipStatus;
  myRole: 'p1' | 'p2';
  opponentName: string;
  opponentAvatarColor: string | null;
  isMyTurn: boolean;
  winnerRole: 'p1' | 'p2' | null;
  didIWin: boolean | null;
  moveCount: number;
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
  };
  opponentBoard: {
    ready: boolean;
    /** Strictly ONLY ships that are already completely sunk (or revealed after status === 'finished') */
    revealedShips: ShipPlacement[];
    myShots: ShotRecord[];
    shipsAlive: number;
  };
  lastShot: {
    by: 'me' | 'opponent';
    x: number;
    y: number;
    result: ShotResult;
  } | null;
}

export interface BattleshipStatsDto {
  botWins: number;
  botLosses: number;
  pvpMyWins: number;
  pvpPartnerWins: number;
}

export interface BattleshipListResponse {
  activeMatches: BattleshipMatchSummaryDto[];
  recentMatches: BattleshipMatchSummaryDto[];
  stats: BattleshipStatsDto;
}

// ---- Pure Game Engine Helpers ----

export function coordKey(x: number, y: number): string {
  return `${x},${y}`;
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
 * Bot shot selection (strictly fair: only inspects `shotsTaken`, NEVER peeks at opponent ships!).
 * - 'easy': uniform random among unshot cells
 * - 'medium': finishes wounded ships along their detected axis, otherwise hunts with checkerboard parity
 */
export function chooseBotShot(
  shotsTaken: readonly ShotRecord[],
  difficulty: 'easy' | 'medium',
  rng: () => number = Math.random,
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
