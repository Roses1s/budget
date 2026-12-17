import { type UnoColor } from '@budget/shared';
import { X } from 'lucide-react';
import { triggerHaptic } from '../../lib/haptics';

interface UnoDeluxeColorWheelProps {
  open: boolean;
  onSelect: (color: UnoColor) => void;
  onClose: () => void;
}

const SEGMENTS: Array<{
  color: UnoColor;
  label: string;
  fill: string;
  hoverFill: string;
  path: string;
  textX: number;
  textY: number;
}> = [
  {
    color: 'red',
    label: 'Красный',
    fill: '#ef4444',
    hoverFill: '#f87171',
    // Top-left quadrant
    path: 'M 100 100 L 100 12 A 88 88 0 0 0 12 100 Z',
    textX: 60,
    textY: 64,
  },
  {
    color: 'blue',
    label: 'Синий',
    fill: '#3b82f6',
    hoverFill: '#60a5fa',
    // Top-right quadrant
    path: 'M 100 100 L 188 100 A 88 88 0 0 0 100 12 Z',
    textX: 140,
    textY: 64,
  },
  {
    color: 'green',
    label: 'Зелёный',
    fill: '#22c55e',
    hoverFill: '#4ade80',
    // Bottom-right quadrant
    path: 'M 100 100 L 100 188 A 88 88 0 0 0 188 100 Z',
    textX: 140,
    textY: 142,
  },
  {
    color: 'yellow',
    label: 'Жёлтый',
    fill: '#eab308',
    hoverFill: '#facc15',
    // Bottom-left quadrant
    path: 'M 100 100 L 12 100 A 88 88 0 0 0 100 188 Z',
    textX: 60,
    textY: 142,
  },
];

/**
 * Радиальное 4-секторное колесо выбора цвета в центре стола для Wild / +4.
 */
export function UnoDeluxeColorWheel({ open, onSelect, onClose }: UnoDeluxeColorWheelProps) {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Выберите активный цвет"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="animate-fade-in fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/55 p-4 backdrop-blur-[3px]"
    >
      <div className="animate-uno-wheel-in relative flex flex-col items-center gap-4">
        <div className="rounded-full bg-black/65 px-4 py-1.5 text-xs font-semibold tracking-wide text-white shadow-lg ring-1 ring-white/15">
          Выберите новый цвет
        </div>

        <div className="relative h-[236px] w-[236px] drop-shadow-[0_18px_40px_rgba(0,0,0,0.65)]">
          <svg viewBox="0 0 200 200" className="h-full w-full overflow-visible">
            <circle
              cx="100"
              cy="100"
              r="94"
              fill="rgba(9, 9, 11, 0.85)"
              stroke="rgba(255,255,255,0.2)"
              strokeWidth="2"
            />
            {SEGMENTS.map((seg) => (
              <g
                key={seg.color}
                role="button"
                tabIndex={0}
                aria-label={seg.label}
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
                  stroke="#09090b"
                  strokeWidth="4"
                  strokeLinejoin="round"
                />
                <text
                  x={seg.textX}
                  y={seg.textY}
                  textAnchor="middle"
                  fill="#ffffff"
                  fontSize="11.5"
                  fontWeight="800"
                  fontFamily="system-ui, -apple-system, sans-serif"
                  style={{ pointerEvents: 'none', textShadow: '0 1px 3px rgba(0,0,0,0.55)' }}
                >
                  {seg.label}
                </text>
              </g>
            ))}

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
      </div>
    </div>
  );
}
