import {
  BOARD_SIZE,
  coordKey,
  getShipCells,
  type Coord,
  type ShipPlacement,
  type ShotRecord,
} from '@budget/shared';
import { X } from 'lucide-react';
import { useMemo } from 'react';

const COL_LABELS = ['А', 'Б', 'В', 'Г', 'Д', 'Е', 'Ж', 'З', 'И', 'К'] as const;

interface BattleshipBoardProps {
  ships: readonly ShipPlacement[];
  shots?: readonly ShotRecord[];
  interactive?: boolean;
  disabled?: boolean;
  lastShotCoord?: Coord | null;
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
  lastShotCoord = null,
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

  return (
    <div
      className="no-select mx-auto w-full max-w-[400px]"
      onMouseLeave={() => onCellHover?.(null)}
    >
      {/* Column labels */}
      <div className="mb-1 grid grid-cols-[20px_repeat(10,minmax(0,1fr))] gap-[3px]">
        <div />
        {COL_LABELS.map((lbl) => (
          <div
            key={lbl}
            className="text-center text-[11px] font-medium text-text-muted tabular-nums"
          >
            {lbl}
          </div>
        ))}
      </div>

      {/* 10 rows */}
      <div role="grid" aria-label={ariaLabel} className="space-y-[3px]">
        {Array.from({ length: BOARD_SIZE }, (_, y) => (
          <div
            key={y}
            role="row"
            className="grid grid-cols-[20px_repeat(10,minmax(0,1fr))] items-center gap-[3px]"
          >
            <div className="pr-0.5 text-right text-[11px] font-medium text-text-muted tabular-nums">
              {y + 1}
            </div>
            {Array.from({ length: BOARD_SIZE }, (_, x) => {
              const key = coordKey(x, y);
              const ship = shipCellMap.get(key);
              const shot = shotMap.get(key);
              const isPreview = previewSet.has(key);
              const isLast = lastKey === key;

              const alreadyShot = Boolean(shot);
              const canTap = interactive && !disabled && !alreadyShot;

              let cellBg = 'bg-bg border-border';
              if (shot?.result === 'sunk') {
                cellBg = 'bg-expense border-expense text-white';
              } else if (shot?.result === 'hit') {
                cellBg = 'bg-expense-soft border-expense text-expense';
              } else if (shot?.result === 'miss') {
                cellBg = shot.auto
                  ? 'bg-surface-subtle/60 border-border/60'
                  : 'bg-surface-subtle border-border';
              } else if (isPreview) {
                cellBg = previewValid
                  ? 'bg-accent/25 border-accent'
                  : 'bg-expense-soft border-expense';
              } else if (ship) {
                cellBg = 'bg-accent border-accent text-accent-fg';
              } else if (canTap) {
                cellBg =
                  'bg-bg border-border hover:border-accent hover:bg-accent-soft/60 active:bg-accent-soft';
              }

              return (
                <button
                  key={x}
                  type="button"
                  role="gridcell"
                  disabled={!interactive || disabled || (alreadyShot && !ship && !onCellClick)}
                  aria-label={`${COL_LABELS[x]}${y + 1}${
                    shot
                      ? shot.result === 'sunk'
                        ? ' потоплен'
                        : shot.result === 'hit'
                          ? ' попадание'
                          : ' промах'
                      : ship
                        ? ' корабль'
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
                  className={`relative flex aspect-square w-full touch-manipulation items-center justify-center rounded-[5px] border transition-colors ${cellBg} ${
                    isLast ? 'ring-2 ring-warning ring-offset-1 ring-offset-surface' : ''
                  } ${!interactive || disabled ? 'cursor-default' : 'cursor-pointer'}`}
                >
                  {shot?.result === 'hit' || shot?.result === 'sunk' ? (
                    <X className="h-3.5 w-3.5 sm:h-4 sm:w-4" strokeWidth={2.5} />
                  ) : shot?.result === 'miss' ? (
                    <span
                      className={`block rounded-full ${
                        shot.auto ? 'h-1 w-1 bg-text-muted/50' : 'h-1.5 w-1.5 bg-text-muted'
                      }`}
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
