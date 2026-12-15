import { type ShipOrientation } from '@budget/shared';

interface ShipSvgProps {
  length: number;
  orientation: ShipOrientation;
  variant: 'normal' | 'selected' | 'sunk';
  compact?: boolean;
}

/**
 * Crisp top-down vector ship silhouettes for all 4 Russian Battleship classes:
 * - 4: Battleship (Линкор) — pointed bow, multi-tier bridge, twin turrets fore & aft
 * - 3: Cruiser (Крейсер) — sleek hull, central superstructure, fore & aft turrets
 * - 2: Destroyer (Эсминец) — agile hull, compact bridge, forward cannon
 * - 1: Patrol Boat (Катер) — streamlined hull, cabin & bow mount
 */
export function ShipSvg({ length, orientation, variant, compact = false }: ShipSvgProps) {
  const hull =
    variant === 'sunk'
      ? 'var(--ship-sunk-hull)'
      : variant === 'selected'
        ? 'var(--warning)'
        : 'var(--ship-hull)';
  const deck =
    variant === 'sunk'
      ? 'var(--ship-sunk-deck)'
      : variant === 'selected'
        ? 'var(--warning)'
        : 'var(--ship-deck)';
  const detail =
    variant === 'sunk'
      ? 'var(--ship-sunk-detail)'
      : variant === 'selected'
        ? '#ffffff'
        : 'var(--ship-detail)';
  const stroke =
    variant === 'sunk'
      ? 'var(--ship-sunk-stroke)'
      : variant === 'selected'
        ? '#ffffff'
        : 'var(--ship-stroke)';

  const w = length * 100;
  const h = 100;
  const viewBox = orientation === 'h' ? `0 0 ${w} ${h}` : `0 0 ${h} ${w}`;
  const groupTransform = orientation === 'v' ? 'translate(100, 0) rotate(90)' : undefined;
  const strokeW = compact ? 5 : 3.5;

  return (
    <svg
      viewBox={viewBox}
      className="h-full w-full overflow-visible"
      aria-hidden="true"
      focusable="false"
    >
      <g transform={groupTransform}>
        {length === 4 ? (
          <>
            {/* 4-cell Battleship hull */}
            <path
              d="M 14 26 Q 10 50 14 74 L 38 84 L 296 84 Q 350 82 390 50 Q 350 18 296 16 L 38 16 Z"
              fill={hull}
              stroke={stroke}
              strokeWidth={strokeW}
              strokeLinejoin="round"
            />
            {/* Inner deck outline */}
            <path
              d="M 26 32 L 44 25 L 290 25 Q 336 27 368 50 Q 336 73 290 75 L 44 75 L 26 68 Z"
              fill={deck}
              opacity={0.78}
            />
            {/* Aft twin turret */}
            <rect x={54} y={37} width={28} height={26} rx={6} fill={detail} opacity={0.92} />
            <line
              x1={54}
              y1={45}
              x2={34}
              y2={45}
              stroke={detail}
              strokeWidth={4.5}
              strokeLinecap="round"
            />
            <line
              x1={54}
              y1={55}
              x2={34}
              y2={55}
              stroke={detail}
              strokeWidth={4.5}
              strokeLinecap="round"
            />
            {/* Central bridge & superstructure */}
            <rect
              x={118}
              y={28}
              width={112}
              height={44}
              rx={10}
              fill={hull}
              stroke={detail}
              strokeWidth={2.5}
              opacity={0.95}
            />
            <rect x={144} y={34} width={52} height={32} rx={6} fill={detail} opacity={0.92} />
            {/* Funnel & radar mast */}
            <ellipse cx={162} cy={50} rx={10} ry={7} fill={hull} opacity={0.85} />
            <circle cx={212} cy={50} r={8} fill={detail} opacity={0.9} />
            <circle cx={212} cy={50} r={3.5} fill={hull} />
            {/* Fore twin turret */}
            <rect x={256} y={36} width={30} height={28} rx={6} fill={detail} opacity={0.95} />
            <line
              x1={286}
              y1={44}
              x2={316}
              y2={44}
              stroke={detail}
              strokeWidth={4.5}
              strokeLinecap="round"
            />
            <line
              x1={286}
              y1={56}
              x2={316}
              y2={56}
              stroke={detail}
              strokeWidth={4.5}
              strokeLinecap="round"
            />
            {/* Bow anchor detail */}
            <circle cx={346} cy={50} r={4.5} fill={detail} opacity={0.8} />
          </>
        ) : length === 3 ? (
          <>
            {/* 3-cell Cruiser hull */}
            <path
              d="M 14 29 Q 10 50 14 71 L 34 81 L 208 81 Q 256 78 290 50 Q 256 22 208 19 L 34 19 Z"
              fill={hull}
              stroke={stroke}
              strokeWidth={strokeW}
              strokeLinejoin="round"
            />
            <path
              d="M 26 35 L 40 28 L 202 28 Q 242 30 270 50 Q 242 70 202 72 L 40 72 L 26 65 Z"
              fill={deck}
              opacity={0.78}
            />
            {/* Aft turret */}
            <rect x={48} y={38} width={24} height={24} rx={5} fill={detail} opacity={0.92} />
            <line
              x1={48}
              y1={50}
              x2={29}
              y2={50}
              stroke={detail}
              strokeWidth={4.5}
              strokeLinecap="round"
            />
            {/* Superstructure & bridge */}
            <rect
              x={98}
              y={30}
              width={76}
              height={40}
              rx={9}
              fill={hull}
              stroke={detail}
              strokeWidth={2.5}
            />
            <rect x={118} y={36} width={38} height={28} rx={6} fill={detail} opacity={0.92} />
            <ellipse cx={134} cy={50} rx={8} ry={6} fill={hull} opacity={0.85} />
            {/* Fore twin turret */}
            <rect x={196} y={37} width={26} height={26} rx={6} fill={detail} opacity={0.95} />
            <line
              x1={222}
              y1={45}
              x2={248}
              y2={45}
              stroke={detail}
              strokeWidth={4.2}
              strokeLinecap="round"
            />
            <line
              x1={222}
              y1={55}
              x2={248}
              y2={55}
              stroke={detail}
              strokeWidth={4.2}
              strokeLinecap="round"
            />
          </>
        ) : length === 2 ? (
          <>
            {/* 2-cell Destroyer hull */}
            <path
              d="M 13 30 Q 9 50 13 70 L 32 80 L 122 80 Q 162 77 190 50 Q 162 23 122 20 L 32 20 Z"
              fill={hull}
              stroke={stroke}
              strokeWidth={strokeW}
              strokeLinejoin="round"
            />
            <path
              d="M 24 36 L 38 29 L 118 29 Q 150 32 172 50 Q 150 68 118 71 L 38 71 L 24 64 Z"
              fill={deck}
              opacity={0.78}
            />
            {/* Aft helipad / deck mark */}
            <circle
              cx={42}
              cy={50}
              r={9}
              fill="none"
              stroke={detail}
              strokeWidth={2.5}
              opacity={0.75}
            />
            {/* Bridge */}
            <rect x={68} y={32} width={48} height={36} rx={8} fill={detail} opacity={0.93} />
            <rect x={80} y={40} width={16} height={20} rx={4} fill={hull} opacity={0.82} />
            {/* Forward cannon */}
            <circle cx={138} cy={50} r={10} fill={detail} opacity={0.95} />
            <line
              x1={146}
              y1={50}
              x2={169}
              y2={50}
              stroke={detail}
              strokeWidth={4.5}
              strokeLinecap="round"
            />
          </>
        ) : (
          <>
            {/* 1-cell Patrol Boat hull */}
            <path
              d="M 14 32 Q 10 50 14 68 L 28 78 L 54 78 Q 76 74 90 50 Q 76 26 54 22 L 28 22 Z"
              fill={hull}
              stroke={stroke}
              strokeWidth={strokeW}
              strokeLinejoin="round"
            />
            <path
              d="M 24 37 L 34 31 L 52 31 Q 67 34 78 50 Q 67 66 52 69 L 34 69 L 24 63 Z"
              fill={deck}
              opacity={0.78}
            />
            {/* Cabin */}
            <rect x={30} y={36} width={28} height={28} rx={7} fill={detail} opacity={0.94} />
            <rect x={44} y={41} width={8} height={18} rx={3} fill={hull} opacity={0.8} />
            {/* Bow gun */}
            <line
              x1={62}
              y1={50}
              x2={76}
              y2={50}
              stroke={detail}
              strokeWidth={4.5}
              strokeLinecap="round"
            />
          </>
        )}
      </g>
    </svg>
  );
}
