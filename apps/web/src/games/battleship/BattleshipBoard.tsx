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
import { Bookmark, X } from 'lucide-react';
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
  const gapPx = compact ? 2 : 3;
  const axisWidthClass = compact ? 'w-[14px]' : 'w-[20px]';

  return (
    <div
      className={`no-select mx-auto w-full ${compact ? 'max-w-[220px]' : 'max-w-[400px]'}`}
      onMouseLeave={() => onCellHover?.(null)}
    >
      {/* Column labels */}
      <div className="mb-1 flex items-center" style={{ gap: `${gapPx}px` }}>
        <div className={`${axisWidthClass} shrink-0`} />
        <div className="grid flex-1 grid-cols-10" style={{ gap: `${gapPx}px` }}>
          {COL_LABELS.map((lbl) => (
            <div
              key={lbl}
              className={`text-center font-medium text-text-muted tabular-nums ${
                compact ? 'text-[9px]' : 'text-[11px]'
              }`}
            >
              {lbl}
            </div>
          ))}
        </div>
      </div>

      {/* Row labels + square 10×10 board */}
      <div className="flex items-stretch" style={{ gap: `${gapPx}px` }}>
        <div
          className={`grid ${axisWidthClass} shrink-0 grid-rows-10`}
          style={{ gap: `${gapPx}px` }}
        >
          {Array.from({ length: BOARD_SIZE }, (_, y) => (
            <div
              key={y}
              className={`flex items-center justify-end pr-0.5 font-medium text-text-muted tabular-nums ${
                compact ? 'text-[9px]' : 'text-[11px]'
              }`}
            >
              {y + 1}
            </div>
          ))}
        </div>

        {/* Relative 10×10 canvas for cells + realistic SVG ship hulls + sunk perimeter outlines */}
        <div className="relative flex-1">
          {/* Layer 1: Interactive 10×10 cells */}
          <div
            role="grid"
            aria-label={ariaLabel}
            className="grid grid-rows-10"
            style={{ gap: `${gapPx}px` }}
          >
            {Array.from({ length: BOARD_SIZE }, (_, y) => (
              <div key={y} role="row" className="grid grid-cols-10" style={{ gap: `${gapPx}px` }}>
                {Array.from({ length: BOARD_SIZE }, (_, x) => {
                  const key = coordKey(x, y);
                  const ship = shipCellMap.get(key);
                  const shot = shotMap.get(key);
                  const isPreview = previewSet.has(key);
                  const isLast = lastKey === key;
                  const isMarked = Boolean(!shot && markedKeys?.has(key));
                  const isOnSunkShip = Boolean(ship && sunkShipIds.has(ship.id));

                  const alreadyShot = Boolean(shot);
                  const canTap = interactive && !disabled && (!alreadyShot || markMode);

                  let cellBg = 'bg-bg border-border';

                  if (shot?.result === 'sunk' || isOnSunkShip) {
                    cellBg = 'bg-expense-soft/90 border-expense/50';
                  } else if (shot?.result === 'hit') {
                    cellBg = 'bg-expense-soft border-expense text-expense';
                  } else if (shot?.result === 'miss') {
                    cellBg = shot.auto
                      ? 'bg-surface-subtle/90 border-border'
                      : 'bg-surface-subtle border-border-strong/60';
                  } else if (isPreview) {
                    cellBg = previewValid
                      ? 'bg-accent/25 border-accent'
                      : 'bg-expense-soft border-expense';
                  } else if (ship) {
                    cellBg = 'bg-accent-soft/40 border-border/70';
                  } else if (isMarked) {
                    cellBg = 'bg-warning-soft border-warning/60 text-warning';
                  } else if (canTap) {
                    cellBg = markMode
                      ? 'bg-bg border-border hover:border-warning hover:bg-warning-soft/50'
                      : 'bg-bg border-border hover:border-accent hover:bg-accent-soft/60 active:bg-accent-soft';
                  }

                  const isDisabledBtn =
                    !interactive || disabled || (alreadyShot && !ship && !onCellClick);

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
                      className={`relative flex aspect-square w-full touch-manipulation items-center justify-center border transition-colors ${
                        compact ? 'rounded-[3px]' : 'rounded-[5px]'
                      } ${cellBg} ${
                        isLast
                          ? 'z-[5] ring-2 ring-warning ring-offset-1 ring-offset-surface animate-shot-pop'
                          : ''
                      } ${!interactive || disabled ? 'cursor-default' : 'cursor-pointer'}`}
                    >
                      {shot?.result === 'hit' || shot?.result === 'sunk' ? (
                        <X
                          className={`relative z-[4] ${
                            compact ? 'h-2.5 w-2.5' : 'h-4 w-4 sm:h-[18px] sm:w-[18px]'
                          } ${
                            shot.result === 'sunk' || ship
                              ? 'text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.75)]'
                              : 'text-expense'
                          }`}
                          strokeWidth={3}
                        />
                      ) : shot?.result === 'miss' ? (
                        <span
                          className={`relative z-[4] block rounded-full ${
                            compact
                              ? shot.auto
                                ? 'h-1 w-1 bg-text-muted/65'
                                : 'h-1.5 w-1.5 bg-text-secondary'
                              : shot.auto
                                ? 'h-1.5 w-1.5 bg-text-muted/65'
                                : 'h-2 w-2 bg-text-secondary'
                          }`}
                        />
                      ) : isMarked ? (
                        <Bookmark
                          className={`relative z-[4] ${compact ? 'h-2.5 w-2.5' : 'h-3.5 w-3.5'}`}
                          strokeWidth={2.2}
                        />
                      ) : null}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>

          {/* Layer 2: Pixel-aligned realistic top-down SVG ship models & crisp sunk perimeter outline */}
          <div className="pointer-events-none absolute inset-0 z-[2]">
            {ships.map((ship) => {
              const cols = ship.orientation === 'h' ? ship.length : 1;
              const rows = ship.orientation === 'v' ? ship.length : 1;
              const isSunk = sunkShipIds.has(ship.id);
              const isSelected = Boolean(selectedShipId && ship.id === selectedShipId);
              const variant = isSunk ? 'sunk' : isSelected ? 'selected' : 'normal';

              const left = `calc(${ship.x} * (10% + ${0.1 * gapPx}px))`;
              const top = `calc(${ship.y} * (10% + ${0.1 * gapPx}px))`;
              const width = `calc(${cols * 10}% - ${(10 - cols) * 0.1 * gapPx}px)`;
              const height = `calc(${rows * 10}% - ${(10 - rows) * 0.1 * gapPx}px)`;

              return (
                <div
                  key={ship.id}
                  style={{ left, top, width, height }}
                  className={`absolute flex items-center justify-center transition-all ${
                    isSunk
                      ? compact
                        ? 'z-[3] rounded-[5px] border-[1.5px] border-expense shadow-[0_0_0_1.5px_var(--surface),0_0_0_3px_var(--expense)]'
                        : 'z-[3] rounded-[7px] border-2 border-expense shadow-[0_0_0_2px_var(--surface),0_0_0_4px_var(--expense)]'
                      : isSelected
                        ? 'z-[3] rounded-[7px] ring-2 ring-warning ring-offset-1 ring-offset-surface'
                        : ''
                  }`}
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
