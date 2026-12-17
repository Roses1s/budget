import { type UnoCard, type UnoCardColor, type UnoColor } from '@budget/shared';
import { memo, useId } from 'react';

export const DELUXE_COLORS: Record<
  UnoCardColor,
  {
    top: string;
    bottom: string;
    glow: string;
    ring: string;
    accent: string;
    label: string;
  }
> = {
  red: {
    top: '#ef4444',
    bottom: '#b91c1c',
    glow: 'rgba(239, 68, 68, 0.45)',
    ring: '#fca5a5',
    accent: '#dc2626',
    label: 'Красный',
  },
  yellow: {
    top: '#facc15',
    bottom: '#ca8a04',
    glow: 'rgba(250, 204, 21, 0.45)',
    ring: '#fef08a',
    accent: '#d97706',
    label: 'Жёлтый',
  },
  green: {
    top: '#22c55e',
    bottom: '#15803d',
    glow: 'rgba(34, 197, 94, 0.45)',
    ring: '#86efac',
    accent: '#16a34a',
    label: 'Зелёный',
  },
  blue: {
    top: '#3b82f6',
    bottom: '#1d4ed8',
    glow: 'rgba(59, 130, 246, 0.48)',
    ring: '#93c5fd',
    accent: '#2563eb',
    label: 'Синий',
  },
  wild: {
    top: '#27272a',
    bottom: '#09090b',
    glow: 'rgba(168, 85, 247, 0.45)',
    ring: '#e4e4e7',
    accent: '#18181b',
    label: 'Любой',
  },
};

function getCornerText(value: UnoCard['value']): string {
  switch (value) {
    case 'skip':
      return '⊘';
    case 'reverse':
      return '⇄';
    case 'draw2':
      return '+2';
    case 'wild':
      return 'W';
    case 'wild4':
      return '+4';
    default:
      return value;
  }
}

export type DeluxeCardSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

const DIMENSIONS: Record<DeluxeCardSize, { cls: string }> = {
  xs: { cls: 'h-[58px] w-[40px]' },
  sm: { cls: 'h-[82px] w-[56px]' },
  md: { cls: 'h-[112px] w-[76px]' },
  lg: { cls: 'h-[132px] w-[90px]' },
  xl: { cls: 'h-[148px] w-[100px]' },
};

interface UnoDeluxeCardProps {
  card: UnoCard;
  size?: DeluxeCardSize;
  activeWildColor?: UnoColor;
  selected?: boolean;
  playable?: boolean;
  highlightGold?: boolean;
  dimmed?: boolean;
  comboIndex?: number | null;
  className?: string;
}

/**
 * Прорисованная глянцевая SVG-карта «УНО Deluxe» (viewBox 100×148):
 * объёмный градиент, белая рамка, диагональный овал, верхний стеклянный блик и сочные символы.
 */
export const UnoDeluxeCard = memo(function UnoDeluxeCard({
  card,
  size = 'md',
  activeWildColor,
  selected = false,
  playable = false,
  highlightGold = false,
  dimmed = false,
  comboIndex = null,
  className = '',
}: UnoDeluxeCardProps) {
  const uid = useId().replace(/:/g, '');
  const colorKey: UnoCardColor =
    card.color === 'wild' && activeWildColor ? activeWildColor : card.color;
  const palette = DELUXE_COLORS[colorKey];
  const corner = getCornerText(card.value);
  const needsUnderline = card.value === '6' || card.value === '9';
  const dim = DIMENSIONS[size];

  const bgGradId = `bg-${uid}`;
  const glossGradId = `gl-${uid}`;

  const ringClass = selected
    ? 'ring-[3px] ring-white shadow-[0_14px_30px_rgba(0,0,0,0.55)]'
    : highlightGold
      ? 'ring-2 ring-amber-300 shadow-[0_0_20px_rgba(251,191,36,0.55)]'
      : playable
        ? 'ring-1 ring-white/55 shadow-[0_10px_22px_rgba(0,0,0,0.45)]'
        : 'shadow-[0_6px_14px_rgba(0,0,0,0.38)]';

  return (
    <div
      className={`no-select relative shrink-0 rounded-[14px] transition-[filter,box-shadow] duration-200 ease-out ${dim.cls} ${ringClass} ${
        dimmed ? 'brightness-[0.58] saturate-[0.7]' : ''
      } ${className}`}
      style={{
        boxShadow: selected ? `0 16px 32px rgba(0,0,0,0.6), 0 0 22px ${palette.glow}` : undefined,
      }}
    >
      <svg
        viewBox="0 0 100 148"
        className="h-full w-full overflow-visible rounded-[14px]"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={bgGradId} x1="12%" y1="0%" x2="88%" y2="100%">
            <stop offset="0%" stopColor={palette.top} />
            <stop offset="100%" stopColor={palette.bottom} />
          </linearGradient>
          <linearGradient id={glossGradId} x1="0%" y1="0%" x2="55%" y2="75%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.42" />
            <stop offset="48%" stopColor="#ffffff" stopOpacity="0.08" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Outer white glossy card body */}
        <rect x="0.75" y="0.75" width="98.5" height="146.5" rx="13" fill="#ffffff" />
        {/* Colored inner face */}
        <rect x="5" y="5" width="90" height="138" rx="9.5" fill={`url(#${bgGradId})`} />

        {/* Subtle inner hairline */}
        <rect
          x="6.5"
          y="6.5"
          width="87"
          height="135"
          rx="8"
          fill="none"
          stroke="rgba(255,255,255,0.28)"
          strokeWidth="1"
        />

        {/* Classic diagonal white oval */}
        <ellipse
          cx="50"
          cy="74"
          rx="34"
          ry="52"
          transform="rotate(24 50 74)"
          fill="#ffffff"
          fillOpacity={card.color === 'wild' && !activeWildColor ? '0.96' : '0.94'}
        />

        {/* Center artwork by card value (pure vector, no heavy feDropShadow filter passes) */}
        {card.value === 'wild' ? (
          <g transform="translate(50 74) rotate(24)">
            <ellipse cx="1.2" cy="2.6" rx="24.5" ry="30.5" fill="rgba(0,0,0,0.22)" />
            <path d="M 0 0 L 0 -30 A 24 30 0 0 1 24 0 Z" fill="#ef4444" />
            <path d="M 0 0 L 24 0 A 24 30 0 0 1 0 30 Z" fill="#3b82f6" />
            <path d="M 0 0 L 0 30 A 24 30 0 0 1 -24 0 Z" fill="#facc15" />
            <path d="M 0 0 L -24 0 A 24 30 0 0 1 0 -30 Z" fill="#22c55e" />
            <ellipse cx="0" cy="0" rx="24" ry="30" fill="none" stroke="#ffffff" strokeWidth="2.5" />
          </g>
        ) : card.value === 'wild4' ? (
          <g>
            <rect
              x="25"
              y="62"
              width="21"
              height="31"
              rx="4"
              transform="rotate(-14 35 77)"
              fill="#3b82f6"
              stroke="#ffffff"
              strokeWidth="2"
            />
            <rect
              x="36"
              y="52"
              width="21"
              height="31"
              rx="4"
              transform="rotate(-4 46 67)"
              fill="#ef4444"
              stroke="#ffffff"
              strokeWidth="2"
            />
            <rect
              x="47"
              y="60"
              width="21"
              height="31"
              rx="4"
              transform="rotate(6 57 75)"
              fill="#22c55e"
              stroke="#ffffff"
              strokeWidth="2"
            />
            <rect
              x="56"
              y="51"
              width="21"
              height="31"
              rx="4"
              transform="rotate(14 66 66)"
              fill="#facc15"
              stroke="#ffffff"
              strokeWidth="2"
            />
          </g>
        ) : card.value === 'draw2' ? (
          <g>
            <rect
              x="32"
              y="62.2"
              width="25"
              height="36"
              rx="4.5"
              transform="rotate(-10 43 78)"
              fill="rgba(0,0,0,0.22)"
            />
            <rect
              x="31"
              y="60"
              width="25"
              height="36"
              rx="4.5"
              transform="rotate(-10 43 78)"
              fill={`url(#${bgGradId})`}
              stroke="#ffffff"
              strokeWidth="2.4"
            />
            <rect
              x="46"
              y="52.2"
              width="25"
              height="36"
              rx="4.5"
              transform="rotate(8 57 68)"
              fill="rgba(0,0,0,0.22)"
            />
            <rect
              x="45"
              y="50"
              width="25"
              height="36"
              rx="4.5"
              transform="rotate(8 57 68)"
              fill={`url(#${bgGradId})`}
              stroke="#ffffff"
              strokeWidth="2.4"
            />
          </g>
        ) : card.value === 'skip' ? (
          <g transform="translate(50 74)">
            <g transform="translate(0 2.4)" opacity="0.22">
              <circle cx="0" cy="0" r="22" fill="none" stroke="#000000" strokeWidth="7" />
              <line
                x1="-15"
                y1="15"
                x2="15"
                y2="-15"
                stroke="#000000"
                strokeWidth="7"
                strokeLinecap="round"
              />
            </g>
            <circle cx="0" cy="0" r="22" fill="none" stroke={palette.accent} strokeWidth="7" />
            <line
              x1="-15"
              y1="15"
              x2="15"
              y2="-15"
              stroke={palette.accent}
              strokeWidth="7"
              strokeLinecap="round"
            />
          </g>
        ) : card.value === 'reverse' ? (
          <g transform="translate(50 74) rotate(-25)">
            <g transform="translate(0 2.6)" fill="rgba(0,0,0,0.2)">
              <path d="M -20 -8 L 6 -8 L 6 -16 L 22 -3 L 6 10 L 6 2 L -20 2 Z" />
              <path d="M 20 8 L -6 8 L -6 16 L -22 3 L -6 -10 L -6 -2 L 20 -2 Z" />
            </g>
            {/* Top arrow right */}
            <path
              d="M -20 -8 L 6 -8 L 6 -16 L 22 -3 L 6 10 L 6 2 L -20 2 Z"
              fill={palette.accent}
            />
            {/* Bottom arrow left */}
            <path
              d="M 20 8 L -6 8 L -6 16 L -22 3 L -6 -10 L -6 -2 L 20 -2 Z"
              fill={palette.accent}
              opacity="0.92"
            />
          </g>
        ) : (
          <g>
            <text
              x="50"
              y="93.4"
              textAnchor="middle"
              fill="rgba(0,0,0,0.2)"
              fontSize="56"
              fontWeight="900"
              fontFamily="system-ui, -apple-system, sans-serif"
              letterSpacing="-2"
            >
              {card.value}
            </text>
            <text
              x="50"
              y="91"
              textAnchor="middle"
              fill={palette.accent}
              fontSize="56"
              fontWeight="900"
              fontFamily="system-ui, -apple-system, sans-serif"
              letterSpacing="-2"
            >
              {card.value}
            </text>
            {needsUnderline ? (
              <>
                <rect x="35" y="98" width="30" height="4.5" rx="2.2" fill="rgba(0,0,0,0.2)" />
                <rect x="35" y="96" width="30" height="4.5" rx="2.2" fill={palette.accent} />
              </>
            ) : null}
          </g>
        )}

        {/* Top-left corner index */}
        <text
          x="13.8"
          y="26.4"
          fill="rgba(0,0,0,0.28)"
          fontSize={corner.length > 1 ? '15' : '18'}
          fontWeight="900"
          fontFamily="system-ui, -apple-system, sans-serif"
        >
          {corner}
        </text>
        <text
          x="13"
          y="25"
          fill="#ffffff"
          fontSize={corner.length > 1 ? '15' : '18'}
          fontWeight="900"
          fontFamily="system-ui, -apple-system, sans-serif"
        >
          {corner}
        </text>

        {/* Bottom-right corner index (rotated 180deg) */}
        <text
          x="87"
          y="123"
          fill="rgba(0,0,0,0.28)"
          fontSize={corner.length > 1 ? '15' : '18'}
          fontWeight="900"
          fontFamily="system-ui, -apple-system, sans-serif"
          transform="translate(-0.8 -1.4) rotate(180 87 123)"
        >
          {corner}
        </text>
        <text
          x="87"
          y="123"
          fill="#ffffff"
          fontSize={corner.length > 1 ? '15' : '18'}
          fontWeight="900"
          fontFamily="system-ui, -apple-system, sans-serif"
          transform="rotate(180 87 123)"
        >
          {corner}
        </text>

        {/* Top diagonal glass highlight */}
        <path
          d="M 5 14.5 Q 5 5 14.5 5 L 85.5 5 Q 95 5 95 14.5 L 95 52 Q 48 68 5 44 Z"
          fill={`url(#${glossGradId})`}
          pointerEvents="none"
        />
      </svg>

      {comboIndex !== null ? (
        <span className="pointer-events-none absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-white bg-amber-500 px-1 text-[10px] font-black text-white shadow-md">
          {comboIndex}
        </span>
      ) : null}
    </div>
  );
});

interface UnoDeluxeCardBackProps {
  size?: DeluxeCardSize;
  countLabel?: string;
  penaltyBadge?: string | null;
  highlight?: boolean;
  className?: string;
}

export const UnoDeluxeCardBack = memo(function UnoDeluxeCardBack({
  size = 'md',
  countLabel,
  penaltyBadge,
  highlight = false,
  className = '',
}: UnoDeluxeCardBackProps) {
  const uid = useId().replace(/:/g, '');
  const dim = DIMENSIONS[size];
  const backGradId = `bk-${uid}`;
  const ovalGradId = `ov-${uid}`;

  return (
    <div
      className={`no-select relative shrink-0 rounded-[14px] ${dim.cls} ${
        highlight
          ? 'ring-2 ring-amber-300 shadow-[0_0_24px_rgba(251,191,36,0.5)]'
          : 'shadow-[0_10px_22px_rgba(0,0,0,0.48)]'
      } ${className}`}
    >
      <svg viewBox="0 0 100 148" className="h-full w-full rounded-[14px]" aria-hidden="true">
        <defs>
          <linearGradient id={backGradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#27272a" />
            <stop offset="100%" stopColor="#09090b" />
          </linearGradient>
          <linearGradient id={ovalGradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#ef4444" />
            <stop offset="100%" stopColor="#991b1b" />
          </linearGradient>
        </defs>

        <rect x="0.75" y="0.75" width="98.5" height="146.5" rx="13" fill="#f4f4f5" />
        <rect x="5" y="5" width="90" height="138" rx="9.5" fill={`url(#${backGradId})`} />
        <rect
          x="8"
          y="8"
          width="84"
          height="132"
          rx="7"
          fill="none"
          stroke="rgba(251, 191, 36, 0.35)"
          strokeWidth="1.2"
        />

        <ellipse
          cx="50"
          cy="74"
          rx="32"
          ry="49"
          transform="rotate(24 50 74)"
          fill={`url(#${ovalGradId})`}
          stroke="#fde047"
          strokeWidth="2.5"
        />

        <text
          x="50"
          y="82"
          textAnchor="middle"
          fill="#fef08a"
          fontSize="24"
          fontWeight="900"
          fontStyle="italic"
          fontFamily="system-ui, -apple-system, sans-serif"
          transform="rotate(-16 50 74)"
          letterSpacing="1"
        >
          UNO
        </text>
      </svg>

      {countLabel ? (
        <span className="pointer-events-none absolute bottom-1.5 left-1/2 -translate-x-1/2 rounded-full bg-black/75 px-2 py-0.5 text-[10px] font-bold tabular-nums text-white/95 backdrop-blur-sm">
          {countLabel}
        </span>
      ) : null}

      {penaltyBadge ? (
        <span className="pointer-events-none absolute -right-2 -top-2 flex h-7 min-w-7 animate-pulse items-center justify-center rounded-full border-2 border-white bg-red-600 px-1.5 text-xs font-black text-white shadow-[0_0_16px_rgba(239,68,68,0.85)]">
          {penaltyBadge}
        </span>
      ) : null}
    </div>
  );
});
