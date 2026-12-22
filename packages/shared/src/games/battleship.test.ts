import { describe, expect, it } from 'vitest';
import {
  chooseBotShot,
  formatCoord,
  generateCenterFleet,
  generateCornerFleet,
  generateEdgeFleet,
  generateRandomFleet,
  getFleetTierCounts,
  resolveShot,
  validateFleetPlacement,
  type ShipPlacement,
  type ShotRecord,
} from './battleship.js';

function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    return state / 0x1_0000_0000;
  };
}

describe('Battleship pure engine & Bot AI', () => {
  it('generates valid 10-ship fleets reliably (no overlaps or diagonal touches)', () => {
    for (let i = 0; i < 20; i++) {
      const fleet = generateRandomFleet(createSeededRng(i + 1));
      expect(fleet).toHaveLength(10);
      expect(validateFleetPlacement(fleet)).toEqual({ valid: true });
    }
  });

  it('rejects fleets with diagonal touching, wrong composition, or out-of-bounds ships', () => {
    // Two 1-cell ships touching diagonally at (0,0) and (1,1)
    const diagonalTouch: ShipPlacement[] = [
      { id: 's1', x: 0, y: 0, length: 4, orientation: 'h' },
      { id: 's2', x: 0, y: 2, length: 3, orientation: 'h' },
      { id: 's3', x: 5, y: 2, length: 3, orientation: 'h' },
      { id: 's4', x: 0, y: 4, length: 2, orientation: 'h' },
      { id: 's5', x: 4, y: 4, length: 2, orientation: 'h' },
      { id: 's6', x: 7, y: 4, length: 2, orientation: 'h' },
      { id: 's7', x: 0, y: 6, length: 1, orientation: 'h' },
      { id: 's8', x: 1, y: 7, length: 1, orientation: 'h' }, // diagonal touch with s7!
      { id: 's9', x: 4, y: 7, length: 1, orientation: 'h' },
      { id: 's10', x: 7, y: 7, length: 1, orientation: 'h' },
    ];
    expect(validateFleetPlacement(diagonalTouch).valid).toBe(false);

    // Fix s8 to (2,6) -> valid!
    const validFleet = diagonalTouch.map((s) => (s.id === 's8' ? { ...s, x: 2, y: 6 } : s));
    expect(validateFleetPlacement(validFleet)).toEqual({ valid: true });

    // Out-of-bounds ship
    const oob = validFleet.map((s) =>
      s.id === 's1' ? { ...s, x: 8, orientation: 'h' as const } : s,
    );
    expect(validateFleetPlacement(oob).valid).toBe(false);
  });

  it('resolves miss, hit, sunk + auto-halo misses, duplicate shot error, and victory detection', () => {
    const fleet: ShipPlacement[] = [
      { id: 's1', x: 0, y: 0, length: 2, orientation: 'h' },
      { id: 's2', x: 5, y: 5, length: 1, orientation: 'h' },
    ];

    const r1 = resolveShot(fleet, [], 9, 9);
    expect(r1.result).toBe('miss');
    expect(r1.allSunk).toBe(false);

    // Duplicate shot throws
    expect(() => resolveShot(fleet, r1.newShots, 9, 9)).toThrow();

    // Hit s1 cell (0,0)
    const r2 = resolveShot(fleet, r1.newShots, 0, 0);
    expect(r2.result).toBe('hit');
    expect(r2.sunkShip).toBeNull();

    // Sink s1 at (1,0) -> halo cells (2,0), (0,1), (1,1), (2,1) auto-marked as miss!
    const r3 = resolveShot(fleet, r2.newShots, 1, 0);
    expect(r3.result).toBe('sunk');
    expect(r3.sunkShip?.id).toBe('s1');
    expect(r3.allSunk).toBe(false);
    expect(r3.newShots.some((s) => s.x === 2 && s.y === 1 && s.result === 'miss' && s.auto)).toBe(
      true,
    );

    // Sink last ship s2 -> allSunk === true!
    const r4 = resolveShot(fleet, r3.newShots, 5, 5);
    expect(r4.result).toBe('sunk');
    expect(r4.allSunk).toBe(true);
  });

  it('medium bot targets orthogonal neighbors on 1 hit and finishes along axis on 2 collinear hits', () => {
    const singleHit: ShotRecord[] = [{ x: 4, y: 4, result: 'hit' }];
    for (let i = 0; i < 10; i++) {
      const pick = chooseBotShot(singleHit, 'medium', createSeededRng(i + 101));
      const manhattan = Math.abs(pick.x - 4) + Math.abs(pick.y - 4);
      expect(manhattan).toBe(1);
    }

    const horizontalHits: ShotRecord[] = [
      { x: 4, y: 4, result: 'hit' },
      { x: 5, y: 4, result: 'hit' },
    ];
    for (let i = 0; i < 10; i++) {
      const pick = chooseBotShot(horizontalHits, 'medium', createSeededRng(i + 201));
      expect(pick.y).toBe(4);
      expect([3, 6]).toContain(pick.x);
    }
  });

  it('medium bot keeps separate wounded ships on the same row in independent hit groups (G-022)', () => {
    const separatedShips: ShotRecord[] = [
      { x: 2, y: 4, result: 'hit' },
      { x: 3, y: 4, result: 'hit' },
      { x: 7, y: 4, result: 'hit' },
      { x: 8, y: 4, result: 'hit' },
    ];

    // The first group should be extended at its own end (x=4), not only at
    // the outermost ends of both groups (x=1 and x=9).
    expect(chooseBotShot(separatedShips, 'medium', () => 0.3)).toEqual({ x: 4, y: 4 });
  });

  it('hard probability-density bot prioritizes center on empty board and finishes wounded axis', () => {
    // On an empty board, center cells (4..5, 4..5) have highest placement density
    const firstPick = chooseBotShot([], 'hard', createSeededRng(301));
    expect(firstPick.x).toBeGreaterThanOrEqual(3);
    expect(firstPick.x).toBeLessThanOrEqual(6);
    expect(firstPick.y).toBeGreaterThanOrEqual(3);
    expect(firstPick.y).toBeLessThanOrEqual(6);

    // With two horizontal hits at (4,4)-(5,4), hard bot MUST extend along row y=4
    const horizontalHits: ShotRecord[] = [
      { x: 4, y: 4, result: 'hit' },
      { x: 5, y: 4, result: 'hit' },
    ];
    for (let i = 0; i < 10; i++) {
      const pick = chooseBotShot(horizontalHits, 'hard', createSeededRng(i + 401), [4, 3, 2, 1]);
      expect(pick.y).toBe(4);
      expect([3, 6]).toContain(pick.x);
    }
  });

  it('generates valid edge-preset fleets, formats Russian coords, and tracks fleet tiers', () => {
    for (let i = 0; i < 10; i++) {
      const edgeFleet = generateEdgeFleet(createSeededRng(i + 501));
      expect(edgeFleet).toHaveLength(10);
      expect(validateFleetPlacement(edgeFleet)).toEqual({ valid: true });
    }

    expect(formatCoord(0, 0)).toBe('А1');
    expect(formatCoord(9, 9)).toBe('К10');

    const fleet = generateRandomFleet(createSeededRng(601));
    const initialTiers = getFleetTierCounts(fleet, []);
    expect(initialTiers).toEqual([
      { length: 4, total: 1, alive: 1 },
      { length: 3, total: 2, alive: 2 },
      { length: 2, total: 3, alive: 3 },
      { length: 1, total: 4, alive: 4 },
    ]);
  });

  it('generates valid corner and center preset fleets reliably', () => {
    for (let i = 0; i < 15; i += 1) {
      const corner = generateCornerFleet(createSeededRng(i + 701));
      expect(corner).toHaveLength(10);
      expect(validateFleetPlacement(corner)).toEqual({ valid: true });

      const center = generateCenterFleet(createSeededRng(i + 801));
      expect(center).toHaveLength(10);
      expect(validateFleetPlacement(center)).toEqual({ valid: true });
    }
  });

  it('rejects malformed fleet entries from untrusted storage (G-015)', () => {
    const valid = generateRandomFleet(createSeededRng(901));
    expect(validateFleetPlacement(null as unknown as typeof valid).valid).toBe(false);

    const withNull = [...valid];
    withNull[0] = null as unknown as (typeof valid)[number];
    expect(validateFleetPlacement(withNull).valid).toBe(false);

    const badOrientation = valid.map((s, i) =>
      i === 0 ? ({ ...s, orientation: 'diag' } as unknown as (typeof valid)[number]) : s,
    );
    expect(validateFleetPlacement(badOrientation).valid).toBe(false);

    const fractional = valid.map((s, i) => (i === 0 ? { ...s, x: s.x + 0.5 } : s));
    expect(validateFleetPlacement(fractional).valid).toBe(false);

    const emptyId = valid.map((s, i) => (i === 0 ? { ...s, id: '   ' } : s));
    expect(validateFleetPlacement(emptyId).valid).toBe(false);

    const longId = valid.map((s, i) => (i === 0 ? { ...s, id: 'x'.repeat(33) } : s));
    expect(validateFleetPlacement(longId).valid).toBe(false);
  });
});
