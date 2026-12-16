import {
  BOARD_SIZE,
  COL_LABELS,
  coordKey,
  getShipCells,
  isShipSunk,
  type Coord,
  type ShipPlacement,
  type ShotRecord,
} from '@budget/shared';
import { useMemo } from 'react';
import { ShipSvg } from './ShipSvg';

interface BattleshipBoardProps {
  ships: readonly ShipPlacement[];
  shots?: readonly ShotRecord[];
  interactive?: boolean;
  disabled?: boolean;
  compact?: boolean;
  lastShotCoord?: Coord | null;
  selectedShipId?: string | null;
  markedKeys?: ReadonlySet<string>;
  markMode?: boolean;
  previewCells?: readonly Coord[];
  previewValid?: boolean;
  onCellClick?: (x: number, y: number) => void;
  onCellHover?: (coord: Coord | null) => void;
  ariaLabel: string;
}

/** Crisp hand-drawn style ballpoint-pen cross (✕) for hits & sunk decks */
function PenCross({ compact }: { compact: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={`relative z-[4] pointer-events-none ${compact ? 'h-3 w-3' : 'h-[62%] w-[62%]'}`}
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M 4.5 5.2 Q 12 11.6 19.3 19.1"
        fill="none"
        stroke="var(--paper-hit)"
        strokeWidth={compact ? 3.2 : 2.7}
        strokeLinecap="round"
      />
      <path
        d="M 19.4 4.8 Q 11.7 12.2 4.7 19.3"
        fill="none"
        stroke="var(--paper-hit)"
        strokeWidth={compact ? 3.2 : 2.7}
        strokeLinecap="round"
      />
    </svg>
  );
}

export function BattleshipBoard({
  ships,
  shots = [],
  interactive = false,
  disabled = false,
  compact = false,
  lastShotCoord = null,
  selectedShipId = null,
  markedKeys,
  markMode = false,
  previewCells = [],
  previewValid = true,
  onCellClick,
  onCellHover,
  ariaLabel,
}: BattleshipBoardProps) {
  const shipCellMap = useMemo(() => {
    const map = new Map<string, ShipPlacement>();
    for (const ship of ships) {
      for (const c of getShipCells(ship)) {
        map.set(coordKey(c.x, c.y), ship);
      }
    }
    return map;
  }, [ships]);

  const shotMap = useMemo(() => {
    const map = new Map<string, ShotRecord>();
    for (const s of shots) {
      map.set(coordKey(s.x, s.y), s);
    }
    return map;
  }, [shots]);

  const sunkShipIds = useMemo(() => {
    const ids = new Set<string>();
    for (const ship of ships) {
      if (isShipSunk(ship, shots)) {
        ids.add(ship.id);
      }
    }
    return ids;
  }, [ships, shots]);

  const previewSet = useMemo(
    () => new Set(previewCells.map((c) => coordKey(c.x, c.y))),
    [previewCells],
  );

  const lastKey = lastShotCoord ? coordKey(lastShotCoord.x, lastShotCoord.y) : null;
  const axisWidthClass = compact ? 'w-[15px]' : 'w-[22px]';
  const gridStepPx = compact ? 12 : 18;

  return (
    <div
      className={`no-select relative mx-auto w-full overflow-hidden rounded-xl border border-[var(--paper-border)] shadow-sm ${
        compact
          ? 'max-w-[236px] py-2 pl-1.5 pr-3.5'
          : 'max-w-[420px] py-3 pl-2 pr-5 sm:py-3.5 sm:pl-2.5 sm:pr-6'
      }`}
      style={{
        backgroundColor: 'var(--paper-bg)',
        backgroundImage:
          'linear-gradient(to right, var(--paper-grid-bg) 1px, transparent 1px), linear-gradient(to bottom, var(--paper-grid-bg) 1px, transparent 1px)',
        backgroundSize: `${gridStepPx}px ${gridStepPx}px`,
      }}
      onMouseLeave={() => onCellHover?.(null)}
    >
      {/* Classic Russian school notebook vertical red margin line */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-y-0 z-[1] ${
          compact ? 'right-[7px] w-[1.5px]' : 'right-[12px] w-[1.5px] sm:right-[14px]'
        }`}
        style={{ backgroundColor: 'var(--paper-margin)' }}
      />

      {/* Column labels А–К in ballpoint-pen blue ink */}
      <div className="relative z-[2] mb-1 flex items-center">
        <div className={`${axisWidthClass} shrink-0`} />
        <div className="grid flex-1 grid-cols-10 px-[2px]">
          {COL_LABELS.map((lbl) => (
            <div
              key={lbl}
              className={`text-center font-semibold italic tabular-nums ${
                compact ? 'text-[9px] leading-none' : 'text-[11px] sm:text-xs'
              }`}
              style={{ color: 'var(--paper-ink)' }}
            >
              {lbl}
            </div>
          ))}
        </div>
      </div>

      {/* Row labels 1–10 + square 10×10 notebook grid */}
      <div className="relative z-[2] flex items-stretch">
        <div className={`grid ${axisWidthClass} shrink-0 grid-rows-10 py-[2px]`}>
          {Array.from({ length: BOARD_SIZE }, (_, y) => (
            <div
              key={y}
              className={`flex items-center justify-end pr-1 font-semibold italic tabular-nums ${
                compact ? 'text-[9px] leading-none' : 'text-[11px] sm:text-xs'
              }`}
              style={{ color: 'var(--paper-ink)' }}
            >
              {y + 1}
            </div>
          ))}
        </div>

        {/* Crisp 2px ballpoint-pen outer frame around the 10×10 grid */}
        <div
          className="relative flex-1 overflow-hidden border-2"
          style={{
            borderColor: 'var(--paper-ink)',
            backgroundColor: 'var(--paper-bg)',
          }}
        >
          {/* Layer 1: Interactive 10×10 single-hairline notebook cells (gap = 0) */}
          <div role="grid" aria-label={ariaLabel} className="grid grid-rows-10">
            {Array.from({ length: BOARD_SIZE }, (_, y) => (
              <div key={y} role="row" className="grid grid-cols-10">
                {Array.from({ length: BOARD_SIZE }, (_, x) => {
                  const key = coordKey(x, y);
                  const ship = shipCellMap.get(key);
                  const shot = shotMap.get(key);
                  const isPreview = previewSet.has(key);
                  const isLast = lastKey === key;
                  const isMarked = Boolean(!shot && markedKeys?.has(key));

                  const alreadyShot = Boolean(shot);
                  const canTap = interactive && !disabled && (!alreadyShot || markMode);
                  const isDisabledBtn =
                    !interactive || disabled || (alreadyShot && !ship && !onCellClick);

                  // Keep cells clean notebook paper; only tint for last-shot highlighter or placement preview
                  let inlineBg: string | undefined;
                  if (isPreview) {
                    inlineBg = previewValid ? 'var(--paper-ink-wash)' : 'var(--paper-hit-wash)';
                  } else if (isLast) {
                    inlineBg = 'var(--paper-highlight)';
                  }

                  return (
                    <button
                      key={x}
                      type="button"
                      role="gridcell"
                      disabled={isDisabledBtn}
                      aria-label={`${COL_LABELS[x]}${y + 1}${
                        shot
                          ? shot.result === 'sunk'
                            ? ' потоплен'
                            : shot.result === 'hit'
                              ? ' попадание'
                              : ' промах'
                          : ship
                            ? ' корабль'
                            : isMarked
                              ? ' пометка'
                              : ' вода'
                      }`}
                      onClick={() => {
                        if (!interactive || disabled) return;
                        onCellClick?.(x, y);
                      }}
                      onMouseEnter={() => {
                        if (interactive && !disabled) {
                          onCellHover?.({ x, y });
                        }
                      }}
                      style={{
                        borderRightColor: x < BOARD_SIZE - 1 ? 'var(--paper-grid)' : undefined,
                        borderBottomColor: y < BOARD_SIZE - 1 ? 'var(--paper-grid)' : undefined,
                        backgroundColor: inlineBg,
                      }}
                      className={`relative flex aspect-square w-full touch-manipulation items-center justify-center transition-colors ${
                        x < BOARD_SIZE - 1 ? 'border-r' : ''
                      } ${y < BOARD_SIZE - 1 ? 'border-b' : ''} ${
                        canTap && !isPreview
                          ? markMode
                            ? 'hover:bg-[var(--paper-highlight)]'
                            : 'hover:bg-[var(--paper-hover)] active:bg-[var(--paper-ink-wash)]'
                          : ''
                      } ${!interactive || disabled ? 'cursor-default' : 'cursor-pointer'}`}
                    >
                      {shot?.result === 'hit' || shot?.result === 'sunk' ? (
                        <span
                          className={
                            isLast
                              ? 'flex h-full w-full items-center justify-center animate-shot-pop'
                              : 'flex h-full w-full items-center justify-center'
                          }
                        >
                          <PenCross compact={compact} />
                        </span>
                      ) : shot?.result === 'miss' ? (
                        /* Both manual misses and auto halo dots around sunk ships use the EXACT same crisp ink dot */
                        <span
                          className={`relative z-[4] block rounded-full ${
                            compact ? 'h-[4.5px] w-[4.5px]' : 'h-[7px] w-[7px] sm:h-2 sm:w-2'
                          } ${isLast ? 'animate-shot-pop' : ''}`}
                          style={{ backgroundColor: 'var(--paper-ink)' }}
                        />
                      ) : isMarked ? (
                        /* Hollow amber pencil circle so manual notes are never confused with shot dots */
                        <span
                          className={`relative z-[4] block rounded-full border-[1.5px] ${
                            compact ? 'h-2.5 w-2.5' : 'h-3.5 w-3.5 sm:h-4 sm:w-4'
                          }`}
                          style={{ borderColor: 'var(--paper-mark)' }}
                        />
                      ) : isPreview ? (
                        <span
                          className="pointer-events-none absolute inset-[2px] rounded-[2px] border border-dashed"
                          style={{
                            borderColor: previewValid ? 'var(--paper-ink)' : 'var(--paper-hit)',
                          }}
                        />
                      ) : null}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>

          {/* Layer 2: Exact percentage-aligned hand-drawn ballpoint-pen hatched ships (gap = 0) */}
          <div className="pointer-events-none absolute inset-0 z-[2]">
            {ships.map((ship) => {
              const cols = ship.orientation === 'h' ? ship.length : 1;
              const rows = ship.orientation === 'v' ? ship.length : 1;
              const isSunk = sunkShipIds.has(ship.id);
              const isSelected = Boolean(selectedShipId && ship.id === selectedShipId);
              const variant = isSunk ? 'sunk' : isSelected ? 'selected' : 'normal';

              return (
                <div
                  key={ship.id}
                  style={{
                    left: `${ship.x * 10}%`,
                    top: `${ship.y * 10}%`,
                    width: `${cols * 10}%`,
                    height: `${rows * 10}%`,
                  }}
                  className="absolute flex items-center justify-center"
                >
                  <ShipSvg
                    length={ship.length}
                    orientation={ship.orientation}
                    variant={variant}
                    compact={compact}
                  />
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
