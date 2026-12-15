import {
  canPlaceShip,
  coordKey,
  FLEET_SIZES,
  generateRandomFleet,
  getShipCells,
  validateFleetPlacement,
  type Coord,
  type ShipOrientation,
  type ShipPlacement,
} from '@budget/shared';
import { Check, RotateCw, Shuffle, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { triggerHaptic } from '../../lib/haptics';
import { BattleshipBoard } from './BattleshipBoard';

const SHIP_TIERS = [
  { length: 4, label: '4-палуб.', total: 1 },
  { length: 3, label: '3-палуб.', total: 2 },
  { length: 2, label: '2-палуб.', total: 3 },
  { length: 1, label: '1-палуб.', total: 4 },
] as const;

interface BattleshipSetupProps {
  submitting: boolean;
  serverError: string | null;
  onSubmitFleet: (ships: ShipPlacement[]) => void;
}

export function BattleshipSetup({ submitting, serverError, onSubmitFleet }: BattleshipSetupProps) {
  // Pre-populate a valid random fleet so 1-tap start works immediately,
  // while players can tap any ship to pick it up or hit "Очистить" for full manual placement.
  const [ships, setShips] = useState<ShipPlacement[]>(() => generateRandomFleet());
  const [selectedLength, setSelectedLength] = useState<number>(4);
  const [orientation, setOrientation] = useState<ShipOrientation>('h');
  const [hoverCoord, setHoverCoord] = useState<Coord | null>(null);
  const [hint, setHint] = useState<string | null>(null);

  const remainingByLength = useMemo(() => {
    const counts: Record<number, number> = { 4: 1, 3: 2, 2: 3, 1: 4 };
    for (const s of ships) {
      counts[s.length] = Math.max(0, (counts[s.length] ?? 0) - 1);
    }
    return counts;
  }, [ships]);

  const activeLength = useMemo(() => {
    if ((remainingByLength[selectedLength] ?? 0) > 0) return selectedLength;
    for (const tier of SHIP_TIERS) {
      if ((remainingByLength[tier.length] ?? 0) > 0) return tier.length;
    }
    return null;
  }, [remainingByLength, selectedLength]);

  // Desktop keyboard shortcut: R / К to rotate ship orientation
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'r' || e.key === 'R' || e.key === 'к' || e.key === 'К') {
        e.preventDefault();
        setOrientation((o) => (o === 'h' ? 'v' : 'h'));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const preview = useMemo(() => {
    if (!hoverCoord || !activeLength) return { cells: [] as Coord[], valid: true };
    const candidate: ShipPlacement = {
      id: '__preview',
      x: hoverCoord.x,
      y: hoverCoord.y,
      length: activeLength,
      orientation,
    };
    return {
      cells: getShipCells(candidate),
      valid: canPlaceShip(ships, candidate),
    };
  }, [hoverCoord, activeLength, orientation, ships]);

  const handleCellClick = (x: number, y: number) => {
    setHint(null);

    // Tap an existing ship -> pick it up (remove from board and select its length)
    const clickedKey = coordKey(x, y);
    const existing = ships.find((s) =>
      getShipCells(s).some((c) => coordKey(c.x, c.y) === clickedKey),
    );
    if (existing) {
      setShips((prev) => prev.filter((s) => s.id !== existing.id));
      setSelectedLength(existing.length);
      setOrientation(existing.orientation);
      triggerHaptic(8);
      return;
    }

    if (!activeLength) {
      setHint(
        'Все 10 кораблей расставлены. Нажмите на корабль, чтобы убрать его, или «Готов к бою».',
      );
      return;
    }

    const nextId = `ship_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const candidate: ShipPlacement = {
      id: nextId,
      x,
      y,
      length: activeLength,
      orientation,
    };

    if (!canPlaceShip(ships, candidate)) {
      setHint(
        'Нельзя поставить сюда: корабль выходит за поле или касается другого (включая углы).',
      );
      triggerHaptic(18);
      return;
    }

    setShips((prev) => [...prev, candidate]);
    triggerHaptic(10);
  };

  const handleRandomize = () => {
    setHint(null);
    setShips(generateRandomFleet());
    triggerHaptic(10);
  };

  const handleClear = () => {
    setHint(null);
    setShips([]);
    setSelectedLength(4);
    triggerHaptic(10);
  };

  const validation = useMemo(() => validateFleetPlacement(ships), [ships]);
  const isReady = ships.length === FLEET_SIZES.length && validation.valid;

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
      {/* Board */}
      <div className="rounded-2xl border border-border bg-surface p-3.5 sm:p-5 lg:col-span-7">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-text">Расставьте свой флот</h2>
            <p className="text-xs text-text-muted">
              Нажмите на клетку, чтобы поставить корабль, или на корабль — чтобы убрать
            </p>
          </div>
          <span className="shrink-0 rounded-lg bg-accent-soft px-2 py-1 text-xs font-semibold text-accent tabular-nums">
            {ships.length} / {FLEET_SIZES.length}
          </span>
        </div>

        <BattleshipBoard
          ships={ships}
          interactive
          disabled={submitting}
          previewCells={preview.cells}
          previewValid={preview.valid}
          onCellClick={handleCellClick}
          onCellHover={setHoverCoord}
          ariaLabel="Поле расстановки кораблей"
        />

        {hint ? (
          <div className="mt-3 rounded-xl bg-warning-soft px-3 py-2 text-xs font-medium text-warning">
            {hint}
          </div>
        ) : null}
      </div>

      {/* Controls & Ship Dock */}
      <div className="space-y-4 rounded-2xl border border-border bg-surface p-4 sm:p-5 lg:col-span-5">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={submitting}
            onClick={handleRandomize}
            className="no-select inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-border bg-bg px-3 text-xs font-medium text-text transition-colors hover:bg-surface-subtle disabled:opacity-50"
          >
            <Shuffle className="h-4 w-4 text-accent" />
            <span>Авторасстановка</span>
          </button>

          <button
            type="button"
            disabled={submitting || ships.length === 0}
            onClick={handleClear}
            className="no-select inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-border bg-bg px-3 text-xs font-medium text-text-secondary transition-colors hover:bg-surface-subtle hover:text-text disabled:opacity-40"
          >
            <Trash2 className="h-4 w-4" />
            <span>Очистить</span>
          </button>
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-medium text-text-secondary">Выбор корабля</span>
            <button
              type="button"
              onClick={() => {
                setOrientation((o) => (o === 'h' ? 'v' : 'h'));
                triggerHaptic(8);
              }}
              className="no-select inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-bg px-2.5 text-xs font-medium text-text transition-colors hover:bg-surface-subtle"
            >
              <RotateCw className="h-3.5 w-3.5 text-accent" />
              <span>{orientation === 'h' ? 'Горизонтально' : 'Вертикально'}</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {SHIP_TIERS.map((tier) => {
              const left = remainingByLength[tier.length] ?? 0;
              const isSelected = activeLength === tier.length;
              return (
                <button
                  key={tier.length}
                  type="button"
                  disabled={left === 0}
                  onClick={() => {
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
          onClick={() => onSubmitFleet(ships)}
          className="no-select flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-accent px-4 text-sm font-semibold text-accent-fg transition-opacity hover:opacity-95 disabled:opacity-45"
        >
          <Check className="h-4 w-4" />
          <span>{submitting ? 'Подтверждение...' : 'Готов к бою'}</span>
        </button>
      </div>
    </div>
  );
}
