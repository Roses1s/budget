import { type UnoColor } from '@budget/shared';
import * as Dialog from '@radix-ui/react-dialog';
import { Check, Flame, X } from 'lucide-react';
import { useHistoryDismiss } from '../../hooks/useHistoryDismiss';
import { triggerHaptic } from '../../lib/haptics';

interface UnoDeluxeColorWheelProps {
  open: boolean;
  onSelect: (color: UnoColor) => void;
  onClose: () => void;
  /** Количество карт каждого цвета в руке игрока для удобного выбора. */
  colorCounts?: Record<UnoColor, number>;
  /** Показывать переключатель «УНО!», если после хода останется ровно 1 карта. */
  showUnoToggle?: boolean;
  unoArmed?: boolean;
  onToggleUno?: () => void;
}

const SEGMENTS: Array<{
  color: UnoColor;
  label: string;
  fill: string;
  path: string;
  textX: number;
  textY: number;
  badgeY: number;
}> = [
  {
    color: 'red',
    label: 'Красный',
    fill: '#ef4444',
    path: 'M 100 100 L 100 12 A 88 88 0 0 0 12 100 Z',
    textX: 60,
    textY: 60,
    badgeY: 75,
  },
  {
    color: 'blue',
    label: 'Синий',
    fill: '#3b82f6',
    path: 'M 100 100 L 188 100 A 88 88 0 0 0 100 12 Z',
    textX: 140,
    textY: 60,
    badgeY: 75,
  },
  {
    color: 'green',
    label: 'Зелёный',
    fill: '#22c55e',
    path: 'M 100 100 L 100 188 A 88 88 0 0 0 188 100 Z',
    textX: 140,
    textY: 134,
    badgeY: 149,
  },
  {
    color: 'yellow',
    label: 'Жёлтый',
    fill: '#eab308',
    path: 'M 100 100 L 12 100 A 88 88 0 0 0 100 188 Z',
    textX: 60,
    textY: 134,
    badgeY: 149,
  },
];

/**
 * Радиальное 4-секторное колесо выбора цвета в центре стола для Wild / +4
 * с подсказкой количества карт каждого цвета в руке.
 */
export function UnoDeluxeColorWheel({
  open,
  onSelect,
  onClose,
  colorCounts,
  showUnoToggle = false,
  unoArmed = false,
  onToggleUno,
}: UnoDeluxeColorWheelProps) {
  useHistoryDismiss(open, onClose, 'uno-color-wheel');

  if (!open) return null;

  const maxCount = colorCounts
    ? Math.max(colorCounts.red, colorCounts.blue, colorCounts.green, colorCounts.yellow)
    : 0;

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="animate-fade-in fixed inset-0 z-50 bg-[var(--scrim)] backdrop-blur-[3px]" />
        <Dialog.Content
          aria-label="Выберите активный цвет"
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center p-4 focus:outline-none"
        >
          <Dialog.Title className="sr-only">Выберите активный цвет</Dialog.Title>
          <div className="animate-uno-wheel-in relative flex flex-col items-center gap-4">
            <div className="rounded-full bg-black/65 px-4 py-1.5 text-xs font-semibold tracking-wide text-white shadow-lg ring-1 ring-white/15">
              Выберите новый цвет
            </div>

            <div className="relative h-[244px] w-[244px] drop-shadow-[0_18px_40px_rgba(0,0,0,0.65)]">
              <svg viewBox="0 0 200 200" className="h-full w-full overflow-visible">
                <circle
                  cx="100"
                  cy="100"
                  r="94"
                  fill="rgba(9, 9, 11, 0.85)"
                  stroke="rgba(255,255,255,0.2)"
                  strokeWidth="2"
                />
                {SEGMENTS.map((seg) => {
                  const count = colorCounts ? colorCounts[seg.color] : null;
                  const isBest = count !== null && count > 0 && count === maxCount;
                  return (
                    <g
                      key={seg.color}
                      role="button"
                      tabIndex={0}
                      aria-label={
                        count !== null ? `${seg.label} — карт в руке: ${count}` : seg.label
                      }
                      onClick={() => {
                        triggerHaptic(14);
                        onSelect(seg.color);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          triggerHaptic(14);
                          onSelect(seg.color);
                        }
                      }}
                      className="cursor-pointer transition-transform duration-150 hover:scale-[1.03] active:scale-[0.97]"
                      style={{ transformOrigin: '100px 100px' }}
                    >
                      <path
                        d={seg.path}
                        fill={seg.fill}
                        stroke={isBest ? '#ffffff' : '#09090b'}
                        strokeWidth={isBest ? '4.5' : '4'}
                        strokeLinejoin="round"
                      />
                      <text
                        x={seg.textX}
                        y={count !== null ? seg.textY : seg.textY + 6}
                        textAnchor="middle"
                        fill={seg.color === 'yellow' ? '#09090b' : '#ffffff'}
                        fontSize="11.5"
                        fontWeight="800"
                        fontFamily="system-ui, -apple-system, sans-serif"
                        style={{ pointerEvents: 'none', textShadow: '0 1px 3px rgba(0,0,0,0.55)' }}
                      >
                        {seg.label}
                      </text>
                      {count !== null ? (
                        <g style={{ pointerEvents: 'none' }}>
                          <rect
                            x={seg.textX - 18}
                            y={seg.badgeY - 9}
                            width="36"
                            height="15"
                            rx="7.5"
                            fill={isBest ? 'rgba(255,255,255,0.95)' : 'rgba(9,9,11,0.45)'}
                          />
                          <text
                            x={seg.textX}
                            y={seg.badgeY + 2}
                            textAnchor="middle"
                            fill={isBest ? '#09090b' : '#ffffff'}
                            fontSize="9.5"
                            fontWeight="800"
                            fontFamily="system-ui, -apple-system, sans-serif"
                          >
                            {count} шт
                          </text>
                        </g>
                      ) : null}
                    </g>
                  );
                })}

                {/* Center cancel hub */}
                <circle
                  cx="100"
                  cy="100"
                  r="26"
                  fill="#18181b"
                  stroke="rgba(255,255,255,0.3)"
                  strokeWidth="2.5"
                />
              </svg>

              <button
                type="button"
                onClick={onClose}
                aria-label="Отменить выбор цвета"
                className="no-select absolute left-1/2 top-1/2 flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full text-white/85 transition-colors hover:bg-white/10 hover:text-white active:scale-95"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {showUnoToggle && onToggleUno ? (
              <button
                type="button"
                aria-pressed={unoArmed}
                onClick={() => {
                  triggerHaptic(14);
                  onToggleUno();
                }}
                className={`no-select inline-flex h-10 items-center gap-2 rounded-full px-5 text-xs font-extrabold uppercase tracking-wide text-white ring-2 transition-all active:scale-95 ${
                  unoArmed
                    ? 'bg-emerald-500 ring-emerald-200 shadow-[0_0_20px_rgba(16,185,129,0.75)]'
                    : 'bg-gradient-to-r from-amber-500 via-orange-500 to-red-600 ring-white shadow-[0_0_20px_rgba(249,115,22,0.75)]'
                }`}
              >
                {unoArmed ? (
                  <>
                    <Check className="h-4 w-4 stroke-[3]" />
                    <span>УНО! будет сказано</span>
                  </>
                ) : (
                  <>
                    <Flame className="h-4 w-4" />
                    <span>Сказать «УНО!»</span>
                  </>
                )}
              </button>
            ) : null}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
