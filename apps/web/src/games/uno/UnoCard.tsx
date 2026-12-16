import { type UnoCard, type UnoCardColor, type UnoColor } from '@budget/shared';

export const UNO_COLOR_STYLES: Record<
  UnoCardColor,
  { bg: string; border: string; text: string; glow: string; chipBg: string }
> = {
  red: {
    bg: '#dc2626',
    border: '#fca5a5',
    text: '#dc2626',
    glow: 'rgba(220, 38, 38, 0.24)',
    chipBg: '#dc2626',
  },
  yellow: {
    bg: '#d97706',
    border: '#fde68a',
    text: '#b45309',
    glow: 'rgba(217, 119, 6, 0.26)',
    chipBg: '#d97706',
  },
  green: {
    bg: '#16a34a',
    border: '#86efac',
    text: '#15803d',
    glow: 'rgba(22, 163, 74, 0.24)',
    chipBg: '#16a34a',
  },
  blue: {
    bg: '#2563eb',
    border: '#93c5fd',
    text: '#1d4ed8',
    glow: 'rgba(37, 99, 235, 0.25)',
    chipBg: '#2563eb',
  },
  wild: {
    bg: '#18181b',
    border: '#a1a1aa',
    text: '#18181b',
    glow: 'rgba(113, 113, 122, 0.25)',
    chipBg: '#18181b',
  },
};

function getCornerLabel(value: UnoCard['value']): string {
  switch (value) {
    case 'skip':
      return '⊘';
    case 'reverse':
      return '⇄';
    case 'draw2':
      return '+2';
    case 'wild':
      return '✦';
    case 'wild4':
      return '+4';
    default:
      return value;
  }
}

interface UnoCardViewProps {
  card: UnoCard;
  size?: 'sm' | 'md' | 'lg';
  activeWildColor?: UnoColor;
  selected?: boolean;
  playable?: boolean;
  dimmed?: boolean;
  comboBadge?: string | null;
  isNew?: boolean;
  onClick?: () => void;
  ariaLabel?: string;
}

const SIZE_CLASSES: Record<'sm' | 'md' | 'lg', { box: string; corner: string; center: string }> = {
  sm: { box: 'h-[76px] w-[52px] rounded-xl', corner: 'text-[10px]', center: 'text-lg' },
  md: { box: 'h-[108px] w-[74px] rounded-2xl', corner: 'text-xs', center: 'text-2xl' },
  lg: { box: 'h-[124px] w-[86px] rounded-2xl', corner: 'text-xs', center: 'text-3xl' },
};

export function UnoCardView({
  card,
  size = 'md',
  activeWildColor,
  selected = false,
  playable = false,
  dimmed = false,
  comboBadge = null,
  isNew = false,
  onClick,
  ariaLabel,
}: UnoCardViewProps) {
  const palette = UNO_COLOR_STYLES[card.color];
  const s = SIZE_CLASSES[size];
  const symbol = getCornerLabel(card.value);
  const isWild = card.color === 'wild';

  const cardInner = (
    <div
      style={{
        backgroundColor: palette.bg,
        boxShadow: selected
          ? `0 12px 24px -6px ${palette.glow}, 0 0 0 3px #ffffff`
          : playable
            ? `0 6px 14px -4px ${palette.glow}`
            : undefined,
      }}
      className={`no-select relative flex shrink-0 select-none items-center justify-center overflow-hidden border-2 border-white/90 text-white transition-all duration-150 ${s.box} ${
        dimmed ? 'opacity-45 saturate-75' : 'opacity-100'
      }`}
    >
      {/* Subtle glossy top edge */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-1/3 bg-gradient-to-b from-white/20 to-transparent"
      />

      {/* Tilted center oval */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute h-[74%] w-[82%] -rotate-[24deg] rounded-[50%] bg-white/95 shadow-inner"
      />

      {/* Wild 4-color emblem or crisp center symbol */}
      {isWild ? (
        <div className="relative z-[2] flex flex-col items-center justify-center">
          <div className="grid h-9 w-9 -rotate-12 grid-cols-2 grid-rows-2 overflow-hidden rounded-full border-2 border-zinc-900 shadow-sm">
            <span style={{ backgroundColor: UNO_COLOR_STYLES.red.bg }} />
            <span style={{ backgroundColor: UNO_COLOR_STYLES.blue.bg }} />
            <span style={{ backgroundColor: UNO_COLOR_STYLES.yellow.bg }} />
            <span style={{ backgroundColor: UNO_COLOR_STYLES.green.bg }} />
          </div>
          {card.value === 'wild4' ? (
            <span className="-mt-2.5 rounded-md bg-zinc-900 px-1.5 py-0.5 text-xs font-black tracking-tight text-white shadow">
              +4
            </span>
          ) : null}
          {activeWildColor ? (
            <span
              className="mt-1 h-2.5 w-6 rounded-full border border-zinc-900/30 shadow-sm"
              style={{ backgroundColor: UNO_COLOR_STYLES[activeWildColor].bg }}
            />
          ) : null}
        </div>
      ) : (
        <span
          className={`relative z-[2] font-black tracking-tight ${s.center}`}
          style={{
            color: palette.text,
            textShadow: '0 1px 0 rgba(0,0,0,0.08)',
          }}
        >
          {symbol}
        </span>
      )}

      {/* Top-left & bottom-right corner indices */}
      <span
        className={`absolute left-1.5 top-1 z-[3] font-extrabold leading-none text-white drop-shadow-sm ${s.corner}`}
      >
        {symbol}
      </span>
      <span
        className={`absolute bottom-1 right-1.5 z-[3] rotate-180 font-extrabold leading-none text-white drop-shadow-sm ${s.corner}`}
      >
        {symbol}
      </span>
    </div>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-label={ariaLabel}
        aria-pressed={selected}
        className={`no-select relative shrink-0 focus:outline-none ${
          selected
            ? 'z-30 -translate-y-4'
            : playable
              ? 'z-10 -translate-y-1 hover:z-20 hover:-translate-y-2'
              : 'z-0'
        } transition-transform duration-150`}
      >
        {cardInner}
        {comboBadge ? (
          <span
            className={`pointer-events-none absolute -right-1.5 -top-2 z-40 flex h-5 min-w-[20px] items-center justify-center rounded-full px-1 text-[10px] font-black text-white shadow ${
              selected ? 'bg-accent ring-2 ring-white' : 'bg-zinc-900/90 ring-1 ring-white/80'
            }`}
          >
            {comboBadge}
          </span>
        ) : null}
        {isNew && !comboBadge ? (
          <span className="pointer-events-none absolute -right-1 -top-1.5 z-40 rounded-full bg-warning px-1.5 py-0.5 text-[9px] font-extrabold text-white shadow">
            NEW
          </span>
        ) : null}
      </button>
    );
  }

  return cardInner;
}

export function UnoCardBack({
  size = 'md',
  label,
  badge,
  onClick,
  disabled = false,
  ariaLabel,
}: {
  size?: 'xs' | 'sm' | 'md' | 'lg';
  label?: string;
  badge?: string | null;
  onClick?: () => void;
  disabled?: boolean;
  ariaLabel?: string;
}) {
  const dims =
    size === 'xs'
      ? 'h-[42px] w-[28px] rounded-md border'
      : size === 'sm'
        ? 'h-[76px] w-[52px] rounded-xl border-2'
        : size === 'lg'
          ? 'h-[124px] w-[86px] rounded-2xl border-2'
          : 'h-[108px] w-[74px] rounded-2xl border-2';

  const content = (
    <div
      className={`no-select relative flex shrink-0 select-none flex-col items-center justify-center overflow-hidden border-white/85 bg-zinc-900 text-white shadow-md ${dims}`}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute h-[70%] w-[82%] -rotate-[24deg] rounded-[50%] bg-red-600"
      />
      {size !== 'xs' ? (
        <span className="relative z-[2] -rotate-12 text-xs font-black tracking-wider text-amber-300 drop-shadow">
          UNO
        </span>
      ) : null}
      {label && size !== 'xs' ? (
        <span className="relative z-[2] mt-0.5 rounded bg-black/55 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-white">
          {label}
        </span>
      ) : null}
      {badge ? (
        <span className="absolute -right-1.5 -top-1.5 z-[4] rounded-full bg-expense px-1.5 py-0.5 text-[10px] font-extrabold text-white shadow">
          {badge}
        </span>
      ) : null}
    </div>
  );

  if (onClick) {
    return (
      <button
        type="button"
        disabled={disabled}
        onClick={onClick}
        aria-label={ariaLabel}
        className="no-select relative shrink-0 transition-transform active:scale-95 disabled:opacity-60"
      >
        {content}
      </button>
    );
  }

  return content;
}
