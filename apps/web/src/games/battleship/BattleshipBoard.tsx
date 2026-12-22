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
import { useEffect, useMemo, useRef, useState } from 'react';
import { ShipSvg } from './ShipSvg';

interface BattleshipBoardProps {
  ships: readonly ShipPlacement[];
  shots?: readonly ShotRecord[];
  interactive?: boolean;
  disabled?: boolean;
  allowShotClick?: boolean;
  compact?: boolean;
  lastShotCoord?: Coord | null;
  selectedShipId?: string | null;
  draggingShipId?: string | null;
  draggableShips?: boolean;
  markedKeys?: ReadonlySet<string>;
  markMode?: boolean;
  previewCells?: readonly Coord[];
  previewValid?: boolean;
  footerNote?: string | null;
  onCellClick?: (x: number, y: number) => void;
  onCellHover?: (coord: Coord | null) => void;
  onShipDragStart?: (ship: ShipPlacement, grabOffset: Coord) => void;
  onShipDragMove?: (ship: ShipPlacement, anchor: Coord) => void;
  onShipDragEnd?: (ship: ShipPlacement, anchor: Coord | null) => void;
  ariaLabel: string;
}

/** Crisp hand-drawn style ballpoint-pen cross (✕) for hits & sunk decks */
function PenCross({ compact }: { compact: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={`pointer-events-none relative z-[4] ${compact ? 'h-3 w-3' : 'h-[64%] w-[64%]'}`}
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

interface ActiveDragSession {
  pointerId: number;
  ship: ShipPlacement;
  grabOffsetX: number;
  grabOffsetY: number;
  startClientX: number;
  startClientY: number;
  moved: boolean;
  lastAnchorKey: string | null;
  lastAnchor: Coord;
}

export function BattleshipBoard({
  ships,
  shots = [],
  interactive = false,
  disabled = false,
  allowShotClick = false,
  compact = false,
  lastShotCoord = null,
  selectedShipId = null,
  draggingShipId = null,
  draggableShips = false,
  markedKeys,
  markMode = false,
  previewCells = [],
  previewValid = true,
  footerNote = null,
  onCellClick,
  onCellHover,
  onShipDragStart,
  onShipDragMove,
  onShipDragEnd,
  ariaLabel,
}: BattleshipBoardProps) {
  const gridRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<ActiveDragSession | null>(null);
  const suppressClickUntilRef = useRef<number>(0);
  const [focusedCell, setFocusedCell] = useState<Coord>({ x: 0, y: 0 });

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

  const tabStopCell = useMemo<Coord | null>(() => {
    if (!interactive || disabled) return null;
    const isAvailable = (x: number, y: number) => allowShotClick || !shotMap.has(coordKey(x, y));
    if (isAvailable(focusedCell.x, focusedCell.y)) return focusedCell;
    for (let y = 0; y < BOARD_SIZE; y += 1) {
      for (let x = 0; x < BOARD_SIZE; x += 1) {
        if (isAvailable(x, y)) return { x, y };
      }
    }
    return null;
  }, [allowShotClick, disabled, focusedCell, interactive, shotMap]);

  const sunkShipIds = useMemo(() => {
    const ids = new Set<string>();
    for (const ship of ships) {
      if (isShipSunk(ship, shots)) {
        ids.add(ship.id);
      }
    }
    return ids;
  }, [ships, shots]);

  const prevSunkIdsRef = useRef<Set<string> | null>(null);
  const [justSunkIds, setJustSunkIds] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    const prev = prevSunkIdsRef.current;
    prevSunkIdsRef.current = sunkShipIds;
    if (!prev || sunkShipIds.size <= prev.size) return;
    const newlySunk: string[] = [];
    for (const id of sunkShipIds) {
      if (!prev.has(id)) newlySunk.push(id);
    }
    if (newlySunk.length === 0) return;
    setJustSunkIds(new Set(newlySunk));
    const timer = window.setTimeout(() => setJustSunkIds(new Set()), 600);
    return () => window.clearTimeout(timer);
  }, [sunkShipIds]);

  const previewSet = useMemo(
    () => new Set(previewCells.map((c) => coordKey(c.x, c.y))),
    [previewCells],
  );

  const lastKey = lastShotCoord ? coordKey(lastShotCoord.x, lastShotCoord.y) : null;

  const getCellFromClientPoint = (clientX: number, clientY: number): Coord | null => {
    const el = gridRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const relX = (clientX - rect.left) / rect.width;
    const relY = (clientY - rect.top) / rect.height;
    const x = Math.max(0, Math.min(BOARD_SIZE - 1, Math.floor(relX * BOARD_SIZE)));
    const y = Math.max(0, Math.min(BOARD_SIZE - 1, Math.floor(relY * BOARD_SIZE)));
    return { x, y };
  };

  const clampShipAnchor = (ship: ShipPlacement, rawX: number, rawY: number): Coord => {
    const maxX = ship.orientation === 'h' ? BOARD_SIZE - ship.length : BOARD_SIZE - 1;
    const maxY = ship.orientation === 'v' ? BOARD_SIZE - ship.length : BOARD_SIZE - 1;
    return {
      x: Math.max(0, Math.min(maxX, rawX)),
      y: Math.max(0, Math.min(maxY, rawY)),
    };
  };

  const handleGridPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggableShips || !interactive || disabled) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    const cell = getCellFromClientPoint(e.clientX, e.clientY);
    if (!cell) return;
    const ship = shipCellMap.get(coordKey(cell.x, cell.y));
    if (!ship) return;

    const grabOffsetX = cell.x - ship.x;
    const grabOffsetY = cell.y - ship.y;
    dragRef.current = {
      pointerId: e.pointerId,
      ship,
      grabOffsetX,
      grabOffsetY,
      startClientX: e.clientX,
      startClientY: e.clientY,
      moved: false,
      lastAnchorKey: coordKey(ship.x, ship.y),
      lastAnchor: { x: ship.x, y: ship.y },
    };

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore on browsers without capture support
    }
  };

  const handleGridPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const session = dragRef.current;
    if (!session || session.pointerId !== e.pointerId) return;

    const dx = e.clientX - session.startClientX;
    const dy = e.clientY - session.startClientY;

    if (!session.moved) {
      if (Math.hypot(dx, dy) < 6) return;
      session.moved = true;
      onShipDragStart?.(session.ship, { x: session.grabOffsetX, y: session.grabOffsetY });
    }

    const cell = getCellFromClientPoint(e.clientX, e.clientY);
    if (!cell) return;
    const anchor = clampShipAnchor(
      session.ship,
      cell.x - session.grabOffsetX,
      cell.y - session.grabOffsetY,
    );
    const key = coordKey(anchor.x, anchor.y);
    if (key !== session.lastAnchorKey) {
      session.lastAnchorKey = key;
      session.lastAnchor = anchor;
      onShipDragMove?.(session.ship, anchor);
    }
  };

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const session = dragRef.current;
    if (!session || session.pointerId !== e.pointerId) return;
    dragRef.current = null;

    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }

    if (session.moved) {
      suppressClickUntilRef.current = Date.now() + 80;
      onShipDragEnd?.(session.ship, cancelled ? null : session.lastAnchor);
    }
  };

  return (
    <div
      className={`no-select relative mx-auto w-full overflow-hidden rounded-xl border border-[var(--paper-border)] shadow-sm ${
        compact ? 'max-w-[236px]' : 'max-w-[420px]'
      }`}
      style={{ backgroundColor: 'var(--paper-bg)' }}
      onMouseLeave={() => onCellHover?.(null)}
    >
      {/* Unified single-sheet notebook layout: exact 11×11 equal-square grid + right margin strip */}
      <div className="flex items-stretch">
        {/* 11×11 unified notebook grid: Row 0 = А–К, Col 0 = 1–10, Rows 1..10 × Cols 1..10 = 10×10 board */}
        <div className="grid aspect-square flex-1 grid-cols-11 grid-rows-11">
          {/* Top-left empty notebook corner square (row 1, col 1) */}
          <div
            aria-hidden="true"
            className="border-b border-r"
            style={{
              borderRightColor: 'var(--paper-grid)',
              borderBottomColor: 'var(--paper-grid)',
            }}
          />

          {/* Column labels А–К — each centered inside its exact matching notebook cell */}
          {COL_LABELS.map((lbl) => (
            <div
              key={lbl}
              aria-hidden="true"
              className={`flex items-center justify-center border-b border-r font-semibold italic tabular-nums ${
                compact ? 'text-[9px] leading-none' : 'text-[11px] sm:text-xs'
              }`}
              style={{
                color: 'var(--paper-ink)',
                borderRightColor: 'var(--paper-grid)',
                borderBottomColor: 'var(--paper-grid)',
              }}
            >
              {lbl}
            </div>
          ))}

          {/* Row labels 1–10 — each centered inside its exact matching notebook cell */}
          {Array.from({ length: BOARD_SIZE }, (_, y) => (
            <div
              key={`row-lbl-${y}`}
              aria-hidden="true"
              style={{
                gridColumn: 1,
                gridRow: y + 2,
                color: 'var(--paper-ink)',
                borderRightColor: 'var(--paper-grid)',
                borderBottomColor: 'var(--paper-grid)',
              }}
              className={`flex items-center justify-center border-b border-r font-semibold italic tabular-nums ${
                compact ? 'text-[9px] leading-none' : 'text-[11px] sm:text-xs'
              }`}
            >
              {y + 1}
            </div>
          ))}

          {/* Interactive 10×10 game field occupying rows 2..11, cols 2..11 of the SAME unified grid */}
          <div
            ref={gridRef}
            style={{ gridColumn: '2 / 12', gridRow: '2 / 12' }}
            className={`relative ${draggableShips ? 'touch-none' : ''}`}
            onPointerDown={handleGridPointerDown}
            onPointerMove={handleGridPointerMove}
            onPointerUp={(e) => finishDrag(e, false)}
            onPointerCancel={(e) => finishDrag(e, true)}
          >
            {/* Layer 1: 10×10 interactive cells sharing exact grid lines with the headers */}
            <div role="grid" aria-label={ariaLabel} className="grid h-full w-full grid-rows-10">
              {Array.from({ length: BOARD_SIZE }, (_, y) => (
                <div key={y} role="row" className="grid grid-cols-10">
                  {Array.from({ length: BOARD_SIZE }, (_, x) => {
                    const key = coordKey(x, y);
                    const ship = shipCellMap.get(key);
                    const shot = shotMap.get(key);
                    const isPreview = previewSet.has(key);
                    const isLast = lastKey === key;
                    const isMarked = Boolean(!shot && markedKeys?.has(key));
                    const isSelectedCell = Boolean(selectedShipId && ship?.id === selectedShipId);

                    const alreadyShot = Boolean(shot);
                    const canTap = interactive && !disabled && !alreadyShot;
                    const isDisabledBtn =
                      !interactive || disabled || (alreadyShot && !allowShotClick);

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
                        data-grid-cell={`${x}-${y}`}
                        disabled={isDisabledBtn}
                        tabIndex={tabStopCell?.x === x && tabStopCell.y === y ? 0 : -1}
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
                        }${isLast ? ' · последний выстрел' : ''}${isSelectedCell ? ' · выбранный корабль' : ''}${
                          isPreview
                            ? ` · ${previewValid ? 'предпросмотр расстановки' : 'недопустимое положение'}`
                            : ''
                        }`}
                        onFocus={() => setFocusedCell({ x, y })}
                        onKeyDown={(event) => {
                          const directions: Record<string, Coord> = {
                            ArrowUp: { x: 0, y: -1 },
                            ArrowDown: { x: 0, y: 1 },
                            ArrowLeft: { x: -1, y: 0 },
                            ArrowRight: { x: 1, y: 0 },
                          };
                          const direction = directions[event.key];
                          if (!direction) return;
                          event.preventDefault();
                          let nextX = x + direction.x;
                          let nextY = y + direction.y;
                          while (
                            nextX >= 0 &&
                            nextX < BOARD_SIZE &&
                            nextY >= 0 &&
                            nextY < BOARD_SIZE
                          ) {
                            const nextButton = gridRef.current?.querySelector<HTMLButtonElement>(
                              `[data-grid-cell="${nextX}-${nextY}"]`,
                            );
                            if (nextButton && !nextButton.disabled) {
                              setFocusedCell({ x: nextX, y: nextY });
                              nextButton.focus();
                              return;
                            }
                            nextX += direction.x;
                            nextY += direction.y;
                          }
                        }}
                        onClick={() => {
                          if (Date.now() < suppressClickUntilRef.current) return;
                          if (!interactive || disabled) return;
                          onCellClick?.(x, y);
                        }}
                        onMouseEnter={() => {
                          if (interactive && !disabled && !dragRef.current) {
                            onCellHover?.({ x, y });
                          }
                        }}
                        style={{
                          borderRightColor: 'var(--paper-grid)',
                          borderBottomColor: 'var(--paper-grid)',
                          backgroundColor: inlineBg,
                        }}
                        className={`relative flex aspect-square w-full touch-manipulation items-center justify-center border-b border-r transition-colors ${
                          canTap && !isPreview
                            ? markMode
                              ? 'hover:bg-[var(--paper-highlight)]'
                              : 'hover:bg-[var(--paper-hover)] active:bg-[var(--paper-ink-wash)]'
                            : ''
                        } ${
                          !interactive || disabled
                            ? 'cursor-default'
                            : draggableShips && ship
                              ? 'cursor-grab active:cursor-grabbing'
                              : 'cursor-pointer'
                        }`}
                      >
                        {shot?.result === 'hit' || shot?.result === 'sunk' ? (
                          <span
                            className={`relative flex h-full w-full items-center justify-center ${
                              isLast ? 'animate-shot-pop' : ''
                            }`}
                          >
                            {isLast ? (
                              <span
                                aria-hidden="true"
                                className="animate-hit-ring pointer-events-none absolute inset-0 rounded-full border-2"
                                style={{
                                  borderColor:
                                    shot.result === 'sunk' ? '#ef4444' : 'var(--paper-hit)',
                                }}
                              />
                            ) : null}
                            <PenCross compact={compact} />
                          </span>
                        ) : shot?.result === 'miss' ? (
                          /* Identical crisp ink dot for manual misses AND auto sunk-ship halo */
                          <span
                            className={`relative z-[4] block rounded-full ${
                              compact ? 'h-[4.5px] w-[4.5px]' : 'h-[7px] w-[7px] sm:h-2 sm:w-2'
                            } ${isLast ? 'animate-shot-pop' : ''}`}
                            style={{ backgroundColor: 'var(--paper-ink)' }}
                          />
                        ) : isMarked ? (
                          /* Hollow amber pencil circle for manual notes */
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

            {/* Layer 2: Exact percentage-aligned hand-drawn ballpoint-pen hatched ships */}
            <div className="pointer-events-none absolute inset-0 z-[2]">
              {ships.map((ship) => {
                const cols = ship.orientation === 'h' ? ship.length : 1;
                const rows = ship.orientation === 'v' ? ship.length : 1;
                const isSunk = sunkShipIds.has(ship.id);
                const isSelected = Boolean(selectedShipId && ship.id === selectedShipId);
                const isDragging = Boolean(draggingShipId && ship.id === draggingShipId);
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
                    className={`absolute flex items-center justify-center transition-opacity ${
                      isDragging ? 'opacity-25' : 'opacity-100'
                    } ${justSunkIds.has(ship.id) ? 'animate-ship-sink' : ''}`}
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

            {/* Layer 3: Crisp 2px ballpoint-pen outer frame sitting directly on the unified grid lines */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-[6] border-2"
              style={{ borderColor: 'var(--paper-ink)' }}
            />
          </div>
        </div>

        {/* Right notebook margin strip sharing the exact 11 horizontal lines + classic red margin line */}
        <div
          aria-hidden="true"
          className={`relative grid shrink-0 grid-rows-11 ${
            compact ? 'w-[12px]' : 'w-[18px] sm:w-[24px]'
          }`}
        >
          {Array.from({ length: BOARD_SIZE + 1 }, (_, rowIdx) => (
            <div
              key={`margin-row-${rowIdx}`}
              className="border-b"
              style={{ borderBottomColor: 'var(--paper-grid)' }}
            />
          ))}
          <div
            className="pointer-events-none absolute inset-y-0 left-[4px] w-[1.5px] sm:left-[6px]"
            style={{ backgroundColor: 'var(--paper-margin)' }}
          />
        </div>
      </div>

      {/* Optional handwritten wager note along the bottom of the notebook sheet */}
      {footerNote && !compact ? (
        <div className="relative flex items-center justify-between gap-2 px-3 py-2 text-xs">
          <span
            className="min-w-0 flex-1 whitespace-pre-wrap break-words font-medium italic"
            style={{ color: 'var(--paper-ink)' }}
          >
            На кону: {footerNote}
          </span>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-[12.5px] w-[1.5px] sm:right-[16.5px]"
            style={{ backgroundColor: 'var(--paper-margin)' }}
          />
        </div>
      ) : null}
    </div>
  );
}
