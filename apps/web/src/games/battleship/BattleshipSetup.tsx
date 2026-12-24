import {
  BOARD_SIZE,
  canPlaceShip,
  coordKey,
  FLEET_SIZES,
  generateCenterFleet,
  generateCornerFleet,
  generateEdgeFleet,
  generateRandomFleet,
  getShipCells,
  validateFleetPlacement,
  type Coord,
  type ShipOrientation,
  type ShipPlacement,
} from '@budget/shared';
import {
  Check,
  Crosshair,
  Gift,
  History,
  LayoutGrid,
  LayoutPanelLeft,
  RotateCw,
  Shuffle,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { triggerHaptic } from '../../lib/haptics';
import { BATTLESHIP_LAST_FLEET_STORAGE_KEY } from '../shared/storageKeys';
import { BattleshipBoard } from './BattleshipBoard';

const SHIP_TIERS = [
  { length: 4, label: '4-палуб.', total: 1 },
  { length: 3, label: '3-палуб.', total: 2 },
  { length: 2, label: '2-палуб.', total: 3 },
  { length: 1, label: '1-палуб.', total: 4 },
] as const;

function readSavedFleet(): ShipPlacement[] | null {
  try {
    const raw = localStorage.getItem(BATTLESHIP_LAST_FLEET_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ShipPlacement[];
    if (Array.isArray(parsed) && validateFleetPlacement(parsed).valid) {
      return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export function writeSavedFleet(ships: ShipPlacement[]): void {
  try {
    localStorage.setItem(BATTLESHIP_LAST_FLEET_STORAGE_KEY, JSON.stringify(ships));
  } catch {
    // ignore
  }
}

interface BattleshipSetupProps {
  submitting: boolean;
  serverError: string | null;
  wager?: string | null;
  cancelling?: boolean;
  onSubmitFleet: (ships: ShipPlacement[]) => void;
  onCancelMatch?: () => void;
}

export function BattleshipSetup({
  submitting,
  serverError,
  wager = null,
  cancelling = false,
  onSubmitFleet,
  onCancelMatch,
}: BattleshipSetupProps) {
  const [ships, setShips] = useState<ShipPlacement[]>(() => generateRandomFleet());
  const [savedFleet] = useState<ShipPlacement[] | null>(() => readSavedFleet());
  const [selectedShipId, setSelectedShipId] = useState<string | null>(null);
  const [selectedLength, setSelectedLength] = useState<number>(4);
  const [orientation, setOrientation] = useState<ShipOrientation>('h');
  const [hoverCoord, setHoverCoord] = useState<Coord | null>(null);
  const [dragState, setDragState] = useState<{ ship: ShipPlacement; anchor: Coord } | null>(null);
  const [hint, setHint] = useState<string | null>(null);

  const selectedShip = useMemo(
    () => (selectedShipId ? (ships.find((s) => s.id === selectedShipId) ?? null) : null),
    [ships, selectedShipId],
  );

  const remainingByLength = useMemo(() => {
    const counts: Record<number, number> = { 4: 1, 3: 2, 2: 3, 1: 4 };
    for (const s of ships) {
      counts[s.length] = Math.max(0, (counts[s.length] ?? 0) - 1);
    }
    return counts;
  }, [ships]);

  const activeLength = useMemo(() => {
    if (selectedShip) return selectedShip.length;
    if ((remainingByLength[selectedLength] ?? 0) > 0) return selectedLength;
    for (const tier of SHIP_TIERS) {
      if ((remainingByLength[tier.length] ?? 0) > 0) return tier.length;
    }
    return null;
  }, [selectedShip, remainingByLength, selectedLength]);

  const activeOrientation: ShipOrientation = selectedShip ? selectedShip.orientation : orientation;

  const rotateSelectedShipInPlace = () => {
    if (!selectedShip) {
      setOrientation((o) => (o === 'h' ? 'v' : 'h'));
      triggerHaptic(8);
      return;
    }

    if (selectedShip.length === 1) {
      setHint('1-палубный корабль одинаковый при любом повороте');
      return;
    }

    const nextOrientation: ShipOrientation = selectedShip.orientation === 'h' ? 'v' : 'h';
    const others = ships.filter((s) => s.id !== selectedShip.id);

    // Try rotating at current anchor, or nudging inward up to length-1 cells if near board edge
    let rotated: ShipPlacement | null = null;
    for (let shift = 0; shift < selectedShip.length; shift++) {
      const nx =
        nextOrientation === 'h'
          ? Math.min(selectedShip.x - shift, BOARD_SIZE - selectedShip.length)
          : selectedShip.x;
      const ny =
        nextOrientation === 'v'
          ? Math.min(selectedShip.y - shift, BOARD_SIZE - selectedShip.length)
          : selectedShip.y;
      if (nx < 0 || ny < 0) continue;

      const candidate: ShipPlacement = {
        ...selectedShip,
        x: nx,
        y: ny,
        orientation: nextOrientation,
      };
      if (canPlaceShip(others, candidate)) {
        rotated = candidate;
        break;
      }
    }

    if (!rotated) {
      triggerHaptic(16);
      setHint('Недостаточно места для поворота здесь — переставьте корабль на свободную клетку');
      return;
    }

    setHint(null);
    triggerHaptic(10);
    setShips((prev) => prev.map((s) => (s.id === selectedShip.id ? rotated : s)));
  };

  const rotateRef = useRef(rotateSelectedShipInPlace);
  rotateRef.current = rotateSelectedShipInPlace;

  // Desktop keyboard shortcut: R / К to rotate ship orientation (works for selected ship too!)
  useEffect(() => {
    if (submitting) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        target?.isContentEditable
      ) {
        return;
      }
      if (document.querySelector('[aria-modal="true"]')) return;
      if (e.key === 'r' || e.key === 'R' || e.key === 'к' || e.key === 'К') {
        e.preventDefault();
        rotateRef.current();
      } else if (e.key === 'Escape') {
        setSelectedShipId(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [submitting]);

  const preview = useMemo(() => {
    if (dragState) {
      const others = ships.filter((s) => s.id !== dragState.ship.id);
      const candidate: ShipPlacement = {
        ...dragState.ship,
        x: dragState.anchor.x,
        y: dragState.anchor.y,
      };
      return {
        cells: getShipCells(candidate),
        valid: canPlaceShip(others, candidate),
      };
    }
    if (!hoverCoord || !activeLength) return { cells: [] as Coord[], valid: true };
    const others = selectedShip ? ships.filter((s) => s.id !== selectedShip.id) : ships;
    const candidate: ShipPlacement = {
      id: selectedShip?.id ?? '__preview',
      x: hoverCoord.x,
      y: hoverCoord.y,
      length: activeLength,
      orientation: activeOrientation,
    };
    return {
      cells: getShipCells(candidate),
      valid: canPlaceShip(others, candidate),
    };
  }, [dragState, hoverCoord, activeLength, activeOrientation, selectedShip, ships]);

  const handleShipDragStart = (ship: ShipPlacement) => {
    setHint(null);
    setHoverCoord(null);
    setSelectedShipId(ship.id);
    setSelectedLength(ship.length);
    setDragState({ ship, anchor: { x: ship.x, y: ship.y } });
    triggerHaptic(8);
  };

  const handleShipDragMove = (ship: ShipPlacement, anchor: Coord) => {
    setDragState({ ship, anchor });
    triggerHaptic(4);
  };

  const handleShipDragEnd = (ship: ShipPlacement, anchor: Coord | null) => {
    setDragState(null);
    if (!anchor) return;
    if (anchor.x === ship.x && anchor.y === ship.y) return;

    const others = ships.filter((s) => s.id !== ship.id);
    const moved: ShipPlacement = { ...ship, x: anchor.x, y: anchor.y };
    if (!canPlaceShip(others, moved)) {
      triggerHaptic(16);
      setHint('Сюда нельзя поставить — корабли не должны касаться друг друга');
      return;
    }

    triggerHaptic(12);
    setShips((prev) => prev.map((s) => (s.id === ship.id ? moved : s)));
    setSelectedShipId(null);
  };

  const handleCellClick = (x: number, y: number) => {
    setHint(null);

    const clickedKey = coordKey(x, y);
    const existing = ships.find((s) =>
      getShipCells(s).some((c) => coordKey(c.x, c.y) === clickedKey),
    );

    // Tapping an existing ship selects it (tapping the already-selected ship rotates it!)
    if (existing) {
      if (existing.id === selectedShipId) {
        rotateSelectedShipInPlace();
      } else {
        triggerHaptic(8);
        setSelectedShipId(existing.id);
        setSelectedLength(existing.length);
      }
      return;
    }

    // Moving a selected ship to an empty cell
    if (selectedShip) {
      const others = ships.filter((s) => s.id !== selectedShip.id);
      const moved: ShipPlacement = {
        ...selectedShip,
        x,
        y,
      };
      if (!canPlaceShip(others, moved)) {
        triggerHaptic(16);
        setHint('Сюда нельзя переставить — корабли не должны касаться друг друга');
        return;
      }
      triggerHaptic(10);
      setShips((prev) => prev.map((s) => (s.id === selectedShip.id ? moved : s)));
      setSelectedShipId(null);
      return;
    }

    if (!activeLength) {
      setHint('Все 10 кораблей расставлены. Нажмите на корабль, чтобы повернуть или переставить.');
      return;
    }

    const usedIds = new Set(ships.map((s) => s.id));
    let nextId = '';
    for (let i = 1; i <= FLEET_SIZES.length + 5; i++) {
      if (!usedIds.has(`s${i}`)) {
        nextId = `s${i}`;
        break;
      }
    }

    const candidate: ShipPlacement = {
      id: nextId || `s${Date.now()}`,
      x,
      y,
      length: activeLength,
      orientation,
    };

    if (!canPlaceShip(ships, candidate)) {
      triggerHaptic(16);
      setHint('Сюда нельзя поставить корабль — не должно быть касаний даже углами');
      return;
    }

    triggerHaptic(10);
    setShips((prev) => [...prev, candidate]);
  };

  const handleRemoveSelected = () => {
    if (!selectedShip) return;
    triggerHaptic(8);
    setSelectedLength(selectedShip.length);
    setOrientation(selectedShip.orientation);
    setShips((prev) => prev.filter((s) => s.id !== selectedShip.id));
    setSelectedShipId(null);
    setHint(null);
  };

  const handleRandomize = () => {
    triggerHaptic(10);
    setShips(generateRandomFleet());
    setSelectedShipId(null);
    setHint(null);
  };

  const handleEdgePreset = () => {
    triggerHaptic(10);
    setShips(generateEdgeFleet());
    setSelectedShipId(null);
    setHint('Применена схема «По краям»');
  };

  const handleCornerPreset = () => {
    triggerHaptic(10);
    setShips(generateCornerFleet());
    setSelectedShipId(null);
    setHint('Применена схема «Углы»');
  };

  const handleCenterPreset = () => {
    triggerHaptic(10);
    setShips(generateCenterFleet());
    setSelectedShipId(null);
    setHint('Применена схема «Центр»');
  };

  const handleLastPreset = () => {
    if (!savedFleet) return;
    triggerHaptic(10);
    setShips(savedFleet.map((s) => ({ ...s })));
    setSelectedShipId(null);
    setHint('Восстановлена прошлая расстановка');
  };

  const handleClear = () => {
    triggerHaptic(10);
    setShips([]);
    setSelectedShipId(null);
    setSelectedLength(4);
    setHint(null);
  };

  const handleConfirm = () => {
    onSubmitFleet(ships);
  };

  const validation = useMemo(() => validateFleetPlacement(ships), [ships]);
  const isReady = validation.valid;

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
      {/* Board */}
      <div className="rounded-2xl border border-border bg-surface p-4 sm:p-5 lg:col-span-7">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-text">Расставьте свой флот</h2>
            <p className="text-xs text-text-muted">
              Перетаскивайте корабли пальцем · повторный тап поворачивает
            </p>
          </div>
          <span className="rounded-full bg-surface-subtle px-2.5 py-1 text-xs font-medium text-text-secondary tabular-nums">
            {ships.length} / {FLEET_SIZES.length}
          </span>
        </div>

        {/* Wager notice shown BEFORE confirming fleet so both partners agree */}
        {wager ? (
          <div className="mb-3 flex items-center gap-2 rounded-xl border border-accent/35 bg-accent-soft/70 px-3 py-2 text-xs">
            <Gift className="h-4 w-4 shrink-0 text-accent" />
            <span className="min-w-0 flex-1 whitespace-pre-wrap break-words text-text">
              <span className="font-semibold text-accent">Партия на желание:</span> {wager}
            </span>
          </div>
        ) : null}

        {/* Selected ship quick-action bar */}
        {selectedShip ? (
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-warning/40 bg-warning-soft px-3 py-2 text-xs">
            <span className="font-medium text-text">
              Выбран {selectedShip.length}-палубный · тапните пустую клетку для переноса
            </span>
            <div className="flex items-center gap-1.5">
              {selectedShip.length > 1 ? (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={rotateSelectedShipInPlace}
                  className="no-select inline-flex h-8 items-center gap-1 rounded-lg bg-surface px-2.5 font-medium text-text shadow-sm active:opacity-80 disabled:opacity-50"
                >
                  <RotateCw className="h-3.5 w-3.5 text-accent" />
                  <span>Повернуть</span>
                </button>
              ) : null}
              <button
                type="button"
                disabled={submitting}
                onClick={handleRemoveSelected}
                className="no-select inline-flex h-8 items-center gap-1 rounded-lg bg-surface px-2.5 font-medium text-expense shadow-sm active:opacity-80 disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Убрать</span>
              </button>
              <button
                type="button"
                aria-label="Снять выделение"
                onClick={() => setSelectedShipId(null)}
                className="no-select inline-flex h-8 w-8 items-center justify-center rounded-lg text-text-muted hover:text-text"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ) : null}

        <BattleshipBoard
          ships={ships}
          interactive={!submitting}
          disabled={submitting}
          draggableShips={!submitting}
          selectedShipId={selectedShipId}
          draggingShipId={dragState?.ship.id ?? null}
          previewCells={preview.cells}
          previewValid={preview.valid}
          onCellClick={handleCellClick}
          onCellHover={setHoverCoord}
          onShipDragStart={handleShipDragStart}
          onShipDragMove={handleShipDragMove}
          onShipDragEnd={handleShipDragEnd}
          ariaLabel="Поле расстановки кораблей"
        />

        {hint ? (
          <div className="mt-3 rounded-xl bg-surface-subtle px-3 py-2 text-xs text-text-secondary">
            {hint}
          </div>
        ) : null}
      </div>

      {/* Controls */}
      <div className="space-y-4 rounded-2xl border border-border bg-surface p-4 sm:p-5 lg:col-span-5">
        {/* Presets */}
        <div>
          <div className="mb-2 text-xs font-medium text-text-secondary">Быстрая расстановка</div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={handleRandomize}
              className="no-select inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-border bg-bg px-3 text-xs font-medium text-text transition-colors hover:bg-surface-subtle disabled:opacity-50"
            >
              <Shuffle className="h-3.5 w-3.5 text-accent" />
              <span>Случайно</span>
            </button>

            <button
              type="button"
              disabled={submitting}
              onClick={handleEdgePreset}
              className="no-select inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-border bg-bg px-3 text-xs font-medium text-text transition-colors hover:bg-surface-subtle disabled:opacity-50"
            >
              <LayoutPanelLeft className="h-3.5 w-3.5 text-accent" />
              <span>По краям</span>
            </button>

            <button
              type="button"
              disabled={submitting}
              onClick={handleCornerPreset}
              className="no-select inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-border bg-bg px-3 text-xs font-medium text-text transition-colors hover:bg-surface-subtle disabled:opacity-50"
            >
              <LayoutGrid className="h-3.5 w-3.5 text-accent" />
              <span>Углы</span>
            </button>

            <button
              type="button"
              disabled={submitting}
              onClick={handleCenterPreset}
              className="no-select inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-border bg-bg px-3 text-xs font-medium text-text transition-colors hover:bg-surface-subtle disabled:opacity-50"
            >
              <Crosshair className="h-3.5 w-3.5 text-accent" />
              <span>Центр</span>
            </button>

            {savedFleet ? (
              <button
                type="button"
                disabled={submitting}
                onClick={handleLastPreset}
                className="no-select inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-border bg-bg px-3 text-xs font-medium text-text transition-colors hover:bg-surface-subtle disabled:opacity-50"
              >
                <History className="h-3.5 w-3.5 text-accent" />
                <span>Прошлая</span>
              </button>
            ) : null}

            <button
              type="button"
              disabled={submitting}
              onClick={handleClear}
              className={`no-select inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-border bg-bg px-3 text-xs font-medium text-text-secondary transition-colors hover:bg-surface-subtle hover:text-text disabled:opacity-50 ${
                savedFleet ? '' : 'col-span-2'
              }`}
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Очистить поле</span>
            </button>
          </div>
        </div>

        {/* Manual placement palette */}
        <div>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-medium text-text-secondary">
              Корабли ({activeOrientation === 'h' ? 'гориз.' : 'верт.'})
            </span>
            <button
              type="button"
              onClick={rotateSelectedShipInPlace}
              className="no-select inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-bg px-2.5 text-xs font-medium text-text transition-colors hover:bg-surface-subtle"
            >
              <RotateCw className="h-3.5 w-3.5 text-accent" />
              <span>Повернуть</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {SHIP_TIERS.map((tier) => {
              const left = remainingByLength[tier.length] ?? 0;
              const isSelected = !selectedShip && activeLength === tier.length;
              return (
                <button
                  key={tier.length}
                  type="button"
                  disabled={left === 0}
                  onClick={() => {
                    setSelectedShipId(null);
                    setSelectedLength(tier.length);
                    triggerHaptic(8);
                  }}
                  className={`no-select flex min-h-[54px] flex-col justify-between rounded-xl border p-2.5 text-left transition-colors disabled:opacity-45 ${
                    isSelected
                      ? 'border-accent bg-accent-soft text-accent'
                      : 'border-border bg-bg text-text hover:bg-surface-subtle'
                  }`}
                >
                  <div className="flex w-full items-center justify-between text-xs font-medium">
                    <span>{tier.label}</span>
                    <span className="tabular-nums">×{left}</span>
                  </div>
                  <div className="mt-1.5 flex gap-1">
                    {Array.from({ length: tier.length }, (_, idx) => (
                      <span
                        key={idx}
                        className={`h-2.5 w-2.5 rounded-[3px] ${
                          isSelected ? 'bg-accent' : 'bg-text-muted/50'
                        }`}
                      />
                    ))}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {serverError ? (
          <div className="rounded-xl bg-expense-soft px-3 py-2.5 text-xs font-medium text-expense">
            {serverError}
          </div>
        ) : null}

        <button
          type="button"
          disabled={!isReady || submitting}
          onClick={handleConfirm}
          className="no-select flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-accent px-4 text-sm font-semibold text-accent-fg transition-opacity hover:opacity-95 disabled:opacity-45"
        >
          <Check className="h-4 w-4" />
          <span>{submitting ? 'Подтверждение...' : 'Готов к бою'}</span>
        </button>

        {onCancelMatch ? (
          <button
            type="button"
            disabled={cancelling || submitting}
            onClick={onCancelMatch}
            className="no-select flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-border bg-bg px-4 text-xs font-medium text-text-muted transition-colors hover:text-expense disabled:opacity-50"
          >
            <span>{cancelling ? 'Отмена...' : 'Отменить партию'}</span>
          </button>
        ) : null}
      </div>
    </div>
  );
}
