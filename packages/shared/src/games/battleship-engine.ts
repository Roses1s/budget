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

export const BATTLESHIP_MODES = ['bot_easy', 'bot_medium', 'bot_hard', 'pvp'] as const;
export type BattleshipMode = (typeof BATTLESHIP_MODES)[number];

export const BATTLESHIP_RULE_SETS = ['classic', 'salvo'] as const;
export type BattleshipRuleSet = (typeof BATTLESHIP_RULE_SETS)[number];

export const BATTLESHIP_STATUSES = ['setup', 'playing', 'finished', 'abandoned'] as const;
export type BattleshipStatus = (typeof BATTLESHIP_STATUSES)[number];

export const SHIP_ORIENTATIONS = ['h', 'v'] as const;
export type ShipOrientation = (typeof SHIP_ORIENTATIONS)[number];

export interface Coord {
  x: number;
  y: number;
}
export interface ShipPlacement {
  id: string;
  x: number;
  y: number;
  length: number;
  orientation: ShipOrientation;
}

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

/** Build the blocked cells (ships plus their one-cell halo) once for a fleet prefix. */
function buildForbiddenCells(
  existingShips: readonly ShipPlacement[],
  ignoreId?: string,
): Set<string> {
  const forbidden = new Set<string>();
  for (const ship of existingShips) {
    if (ship.id === ignoreId) continue;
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
  return forbidden;
}

function canPlaceShipAgainstForbidden(
  candidate: ShipPlacement,
  forbidden: ReadonlySet<string>,
): boolean {
  for (const c of getShipCells(candidate)) {
    if (c.x < 0 || c.x >= BOARD_SIZE || c.y < 0 || c.y >= BOARD_SIZE) return false;
    if (forbidden.has(coordKey(c.x, c.y))) return false;
  }
  return true;
}

/**
 * Checks whether a single candidate ship can be placed alongside existing ships
 * without going out of bounds, overlapping, or touching diagonally.
 */
export function canPlaceShip(
  existingShips: readonly ShipPlacement[],
  candidate: ShipPlacement,
): boolean {
  return canPlaceShipAgainstForbidden(candidate, buildForbiddenCells(existingShips, candidate.id));
}

export interface FleetValidationResult {
  valid: boolean;
  error?: string;
}

export function validateFleetPlacement(ships: readonly ShipPlacement[]): FleetValidationResult {
  if (!Array.isArray(ships)) {
    return { valid: false, error: 'Некорректные данные флота' };
  }
  if (ships.length !== FLEET_SIZES.length) {
    return { valid: false, error: `Нужно расставить ровно ${FLEET_SIZES.length} кораблей` };
  }

  for (const ship of ships) {
    if (!ship || typeof ship !== 'object') {
      return { valid: false, error: 'Некорректные данные корабля' };
    }
    if (typeof ship.id !== 'string' || ship.id.trim().length === 0 || ship.id.length > 32) {
      return { valid: false, error: 'Некорректный идентификатор корабля' };
    }
    if (ship.orientation !== 'h' && ship.orientation !== 'v') {
      return { valid: false, error: 'Некорректная ориентация корабля' };
    }
    if (!Number.isInteger(ship.x) || !Number.isInteger(ship.y) || !Number.isInteger(ship.length)) {
      return { valid: false, error: 'Координаты и длина корабля должны быть целыми числами' };
    }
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

function generateFleet(
  rng: () => number,
  isPreferred?: (cells: readonly Coord[], length: number) => boolean,
): ShipPlacement[] | null {
  for (let attempt = 0; attempt < 200; attempt++) {
    const placed: ShipPlacement[] = [];
    let failed = false;

    for (let idx = 0; idx < FLEET_SIZES.length; idx++) {
      const length = FLEET_SIZES[idx]!;
      const preferredCandidates: ShipPlacement[] = [];
      const candidates: ShipPlacement[] = [];
      const orientations: ShipOrientation[] = length === 1 ? ['h'] : ['h', 'v'];
      // The forbidden halo is invariant while enumerating this ship's candidates.
      const forbidden = buildForbiddenCells(placed);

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
            if (!canPlaceShipAgainstForbidden(candidate, forbidden)) continue;
            candidates.push(candidate);
            if (isPreferred?.(getShipCells(candidate), length)) {
              preferredCandidates.push(candidate);
            }
          }
        }
      }

      const pool = preferredCandidates.length > 0 ? preferredCandidates : candidates;
      if (pool.length === 0) {
        failed = true;
        break;
      }

      placed.push(pool[Math.floor(rng() * pool.length)]!);
    }

    if (!failed) return placed;
  }

  return null;
}

export function generateRandomFleet(rng: () => number = Math.random): ShipPlacement[] {
  const fleet = generateFleet(rng);
  if (fleet) return fleet;
  throw new Error('Failed to generate valid Battleship fleet');
}

/** Generates a valid fleet that prefers candidates matching the supplied placement strategy. */
function generatePreferredFleet(
  isPreferred: (cells: readonly Coord[], length: number) => boolean,
  rng: () => number = Math.random,
): ShipPlacement[] {
  return generateFleet(rng, isPreferred) ?? generateRandomFleet(rng);
}

export function generateEdgeFleet(rng: () => number = Math.random): ShipPlacement[] {
  return generatePreferredFleet(
    (cells, length) =>
      length >= 2 &&
      cells.every(
        (c) => c.x === 0 || c.x === BOARD_SIZE - 1 || c.y === 0 || c.y === BOARD_SIZE - 1,
      ),
    rng,
  );
}

export function generateCornerFleet(rng: () => number = Math.random): ShipPlacement[] {
  return generatePreferredFleet(
    (cells) =>
      cells.every((c) => {
        const nearX = c.x <= 3 || c.x >= BOARD_SIZE - 4;
        const nearY = c.y <= 3 || c.y >= BOARD_SIZE - 4;
        return nearX && nearY;
      }),
    rng,
  );
}

export function generateCenterFleet(rng: () => number = Math.random): ShipPlacement[] {
  return generatePreferredFleet(
    (cells) =>
      cells.every((c) => c.x >= 2 && c.x <= BOARD_SIZE - 3 && c.y >= 2 && c.y <= BOARD_SIZE - 3),
    rng,
  );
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

  // Medium AI groups orthogonally connected hits before extending a wounded ship.
  // Independent ships on the same row/column must not be treated as one long vessel.
  const wounded = shotsTaken.filter((s) => s.result === 'hit');
  if (wounded.length > 0) {
    const ungroupedHits = new Map<string, Coord>();
    for (const hit of wounded) {
      ungroupedHits.set(coordKey(hit.x, hit.y), { x: hit.x, y: hit.y });
    }

    const hitGroups: Coord[][] = [];
    while (ungroupedHits.size > 0) {
      const start = ungroupedHits.values().next().value as Coord | undefined;
      if (!start) break;
      ungroupedHits.delete(coordKey(start.x, start.y));
      const group = [start];
      const queue = [start];

      for (let index = 0; index < queue.length; index += 1) {
        const current = queue[index]!;
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ] as const) {
          const key = coordKey(current.x + dx, current.y + dy);
          const adjacent = ungroupedHits.get(key);
          if (!adjacent) continue;
          ungroupedHits.delete(key);
          group.push(adjacent);
          queue.push(adjacent);
        }
      }
      hitGroups.push(group);
    }

    const candidates: Coord[] = [];
    const addIfUnshot = (x: number, y: number) => {
      if (x < 0 || x >= BOARD_SIZE || y < 0 || y >= BOARD_SIZE) return;
      if (!shotSet.has(coordKey(x, y)) && !candidates.some((c) => c.x === x && c.y === y)) {
        candidates.push({ x, y });
      }
    };
    const addNeighborTargets = (hits: readonly Coord[]) => {
      for (const hit of hits) {
        addIfUnshot(hit.x + 1, hit.y);
        addIfUnshot(hit.x - 1, hit.y);
        addIfUnshot(hit.x, hit.y + 1);
        addIfUnshot(hit.x, hit.y - 1);
      }
    };

    for (const group of hitGroups) {
      const sameRow = group.every((hit) => hit.y === group[0]!.y);
      const sameColumn = group.every((hit) => hit.x === group[0]!.x);
      if (group.length > 1 && sameRow) {
        const xs = group.map((hit) => hit.x);
        addIfUnshot(Math.min(...xs) - 1, group[0]!.y);
        addIfUnshot(Math.max(...xs) + 1, group[0]!.y);
      } else if (group.length > 1 && sameColumn) {
        const ys = group.map((hit) => hit.y);
        addIfUnshot(group[0]!.x, Math.min(...ys) - 1);
        addIfUnshot(group[0]!.x, Math.max(...ys) + 1);
      } else {
        addNeighborTargets(group);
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
