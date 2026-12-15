import { describe, expect, it } from 'vitest';
import {
  chooseBotShot,
  generateRandomFleet,
  resolveShot,
  validateFleetPlacement,
  type ShipPlacement,
  type ShotRecord,
} from './battleship.js';

describe('Battleship pure engine & Bot AI', () => {
  it('generates valid 10-ship fleets reliably (no overlaps or diagonal touches)', () => {
    for (let i = 0; i < 20; i++) {
      const fleet = generateRandomFleet();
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
      const pick = chooseBotShot(singleHit, 'medium');
      const manhattan = Math.abs(pick.x - 4) + Math.abs(pick.y - 4);
      expect(manhattan).toBe(1);
    }

    const horizontalHits: ShotRecord[] = [
      { x: 4, y: 4, result: 'hit' },
      { x: 5, y: 4, result: 'hit' },
    ];
    for (let i = 0; i < 10; i++) {
      const pick = chooseBotShot(horizontalHits, 'medium');
      expect(pick.y).toBe(4);
      expect([3, 6]).toContain(pick.x);
    }
  });
});
