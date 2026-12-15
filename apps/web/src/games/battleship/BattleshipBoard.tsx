import {
  BOARD_SIZE,
  COL_LABELS,
  coordKey,
  getShipCells,
  type Coord,
  type ShipPlacement,
  type ShotRecord,
} from '@budget/shared';
import { Bookmark, X } from 'lucide-react';
import { useMemo } from 'react';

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

  const previewSet = useMemo(
    () => new Set(previewCells.map((c) => coordKey(c.x, c.y))),
    [previewCells],
  );

  const lastKey = lastShotCoord ? coordKey(lastShotCoord.x, lastShotCoord.y) : null;

  const gridColsClass = compact
    ? 'grid-cols-[14px_repeat(10,minmax(0,1fr))] gap-[2px]'
    : 'grid-cols-[20px_repeat(10,minmax(0,1fr))] gap-[3px]';

  return (
    <div
      className={`no-select mx-auto w-full ${compact ? 'max-w-[220px]' : 'max-w-[400px]'}`}
      onMouseLeave={() => onCellHover?.(null)}
    >
      {/* Column labels */}
      <div className={`mb-1 grid ${gridColsClass}`}>
        <div />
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

      {/* 10 rows */}
      <div
        role="grid"
        aria-label={ariaLabel}
        className={compact ? 'space-y-[2px]' : 'space-y-[3px]'}
      >
        {Array.from({ length: BOARD_SIZE }, (_, y) => (
          <div key={y} role="row" className={`grid items-center ${gridColsClass}`}>
            <div
              className={`pr-0.5 text-right font-medium text-text-muted tabular-nums ${
                compact ? 'text-[9px]' : 'text-[11px]'
              }`}
            >
              {y + 1}
            </div>
            {Array.from({ length: BOARD_SIZE }, (_, x) => {
              const key = coordKey(x, y);
              const ship = shipCellMap.get(key);
              const shot = shotMap.get(key);
              const isPreview = previewSet.has(key);
              const isLast = lastKey === key;
              const isSelectedShip = Boolean(ship && selectedShipId && ship.id === selectedShipId);
              const isMarked = Boolean(!shot && markedKeys?.has(key));

              const alreadyShot = Boolean(shot);
              const canTap =
                interactive && !disabled && (!alreadyShot || (markMode && !alreadyShot));

              // Connected ship hull detection (merges adjacent segments of the same ship)
              const hasLeft = Boolean(ship && shipCellMap.get(coordKey(x - 1, y))?.id === ship.id);
              const hasRight = Boolean(ship && shipCellMap.get(coordKey(x + 1, y))?.id === ship.id);
              const hasTop = Boolean(ship && shipCellMap.get(coordKey(x, y - 1))?.id === ship.id);
              const hasBottom = Boolean(
                ship && shipCellMap.get(coordKey(x, y + 1))?.id === ship.id,
              );

              let radiusClass = compact ? 'rounded-[3px]' : 'rounded-[5px]';
              if (ship) {
                const tl =
                  !hasTop && !hasLeft
                    ? compact
                      ? 'rounded-tl-[4px]'
                      : 'rounded-tl-[7px]'
                    : 'rounded-tl-none';
                const tr =
                  !hasTop && !hasRight
                    ? compact
                      ? 'rounded-tr-[4px]'
                      : 'rounded-tr-[7px]'
                    : 'rounded-tr-none';
                const bl =
                  !hasBottom && !hasLeft
                    ? compact
                      ? 'rounded-bl-[4px]'
                      : 'rounded-bl-[7px]'
                    : 'rounded-bl-none';
                const br =
                  !hasBottom && !hasRight
                    ? compact
                      ? 'rounded-br-[4px]'
                      : 'rounded-br-[7px]'
                    : 'rounded-br-none';
                radiusClass = `${tl} ${tr} ${bl} ${br}`;
              }

              let cellBg = 'bg-bg border-border';
              let bridgeColor = '';

              if (shot?.result === 'sunk') {
                cellBg = 'bg-expense border-expense text-white';
                bridgeColor = 'bg-expense';
              } else if (shot?.result === 'hit') {
                cellBg = 'bg-expense-soft border-expense text-expense';
                bridgeColor = ship ? 'bg-expense-soft' : '';
              } else if (shot?.result === 'miss') {
                cellBg = shot.auto
                  ? 'bg-surface-subtle/60 border-border/60'
                  : 'bg-surface-subtle border-border';
              } else if (isPreview) {
                cellBg = previewValid
                  ? 'bg-accent/25 border-accent'
                  : 'bg-expense-soft border-expense';
              } else if (ship) {
                cellBg = isSelectedShip
                  ? 'bg-warning border-warning text-white'
                  : 'bg-accent border-accent text-accent-fg';
                bridgeColor = isSelectedShip ? 'bg-warning' : 'bg-accent';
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
                  className={`relative flex aspect-square w-full touch-manipulation items-center justify-center border transition-colors ${radiusClass} ${cellBg} ${
                    isLast
                      ? 'z-10 ring-2 ring-warning ring-offset-1 ring-offset-surface animate-shot-pop'
                      : isSelectedShip
                        ? 'z-10 ring-2 ring-warning/70'
                        : ''
                  } ${!interactive || disabled ? 'cursor-default' : 'cursor-pointer'}`}
                >
                  {/* Visual hull bridges connecting adjacent segments of the same ship */}
                  {ship && hasRight && bridgeColor ? (
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none absolute top-0 bottom-0 z-[1] ${
                        compact ? '-right-[3px] w-[4px]' : '-right-[4px] w-[5px]'
                      } ${bridgeColor}`}
                    />
                  ) : null}
                  {ship && hasBottom && bridgeColor ? (
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none absolute left-0 right-0 z-[1] ${
                        compact ? '-bottom-[3px] h-[4px]' : '-bottom-[4px] h-[5px]'
                      } ${bridgeColor}`}
                    />
                  ) : null}

                  {shot?.result === 'hit' || shot?.result === 'sunk' ? (
                    <X
                      className={`relative z-[2] ${
                        compact ? 'h-2.5 w-2.5' : 'h-3.5 w-3.5 sm:h-4 sm:w-4'
                      }`}
                      strokeWidth={2.6}
                    />
                  ) : shot?.result === 'miss' ? (
                    <span
                      className={`relative z-[2] block rounded-full ${
                        compact
                          ? shot.auto
                            ? 'h-0.5 w-0.5 bg-text-muted/50'
                            : 'h-1 w-1 bg-text-muted'
                          : shot.auto
                            ? 'h-1 w-1 bg-text-muted/50'
                            : 'h-1.5 w-1.5 bg-text-muted'
                      }`}
                    />
                  ) : isMarked ? (
                    <Bookmark
                      className={`relative z-[2] ${compact ? 'h-2.5 w-2.5' : 'h-3.5 w-3.5'}`}
                      strokeWidth={2.2}
                    />
                  ) : null}
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
