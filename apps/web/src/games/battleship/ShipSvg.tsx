import { type ShipOrientation } from '@budget/shared';
import { useMemo } from 'react';

interface ShipSvgProps {
  length: number;
  orientation: ShipOrientation;
  variant: 'normal' | 'selected' | 'sunk';
  compact?: boolean;
}

/**
 * Hand-drawn ballpoint-pen hatched ship drawn directly inside notebook grid cells:
 * - normal: classic blue ballpoint pen double-pass outline + 45° diagonal hatching
 * - selected: warm highlighter wash + amber-ink outline (during fleet setup)
 * - sunk: red ballpoint pen outline + dense cross-hatching
 */
export function ShipSvg({ length, orientation, variant, compact = false }: ShipSvgProps) {
  const w = length * 100;
  const h = 100;
  const pad = 7;
  const x1 = pad;
  const y1 = pad;
  const x2 = w - pad;
  const y2 = h - pad;
  const innerW = x2 - x1;
  const innerH = y2 - y1;

  const inkColor =
    variant === 'sunk'
      ? 'var(--paper-hit)'
      : variant === 'selected'
        ? 'var(--paper-mark)'
        : 'var(--paper-ink)';

  const fillWash =
    variant === 'sunk'
      ? 'var(--paper-hit-wash)'
      : variant === 'selected'
        ? 'var(--paper-highlight)'
        : 'var(--paper-ink-wash)';

  // Compute diagonal 45° hatching lines clipped strictly inside [x1..x2] × [y1..y2]
  // (explicit lines avoid SVG <pattern>/<clipPath> ID collisions when multiple boards mount)
  const { primaryHatch, crossHatch } = useMemo(() => {
    const step = compact ? 28 : 22;
    const primary: Array<{ ax: number; ay: number; bx: number; by: number }> = [];
    const cross: Array<{ ax: number; ay: number; bx: number; by: number }> = [];

    // Lines where (x - x1) + (y - y1) = d  (top-right to bottom-left diagonal '/')
    const maxD = innerW + innerH;
    for (let d = step * 0.7; d < maxD; d += step) {
      const p1x = d <= innerW ? x1 + d : x2;
      const p1y = d <= innerW ? y1 : y1 + (d - innerW);
      const p2x = d <= innerH ? x1 : x1 + (d - innerH);
      const p2y = d <= innerH ? y1 + d : y2;
      primary.push({ ax: p1x, ay: p1y, bx: p2x, by: p2y });
    }

    // Counter-diagonal '\' for sunk ships so they read as crossed-out in red pen
    if (variant === 'sunk') {
      const crossStep = compact ? 34 : 28;
      for (let d = crossStep * 0.7; d < maxD; d += crossStep) {
        const p1x = d <= innerW ? x2 - d : x1;
        const p1y = d <= innerW ? y1 : y1 + (d - innerW);
        const p2x = d <= innerH ? x2 : x2 - (d - innerH);
        const p2y = d <= innerH ? y1 + d : y2;
        cross.push({ ax: p1x, ay: p1y, bx: p2x, by: p2y });
      }
    }

    return { primaryHatch: primary, crossHatch: cross };
  }, [compact, innerH, innerW, variant, x1, x2, y1, y2]);

  const viewBox = orientation === 'h' ? `0 0 ${w} ${h}` : `0 0 ${h} ${w}`;
  const groupTransform = orientation === 'v' ? 'translate(100, 0) rotate(90)' : undefined;
  const outlineWidth = compact ? 8 : 5.5;
  const hatchWidth = compact ? 4.8 : 3.2;

  // Slightly organic hand-drawn outer box path (two gentle passes like a ballpoint pen)
  const mainOutline = `M ${x1 + 2} ${y1} Q ${w * 0.5} ${y1 - 1.5} ${x2 - 1} ${y1 + 1} L ${x2} ${y2 - 2} Q ${w * 0.5} ${y2 + 1.5} ${x1 + 1} ${y2 - 1} Z`;
  const secondPass = `M ${x1} ${y1 + 2} L ${x2 - 2} ${y1} L ${x2 - 1} ${y2} L ${x1 + 2} ${y2 - 1} Z`;

  return (
    <svg
      viewBox={viewBox}
      className="h-full w-full overflow-visible"
      aria-hidden="true"
      focusable="false"
    >
      <g transform={groupTransform}>
        {/* Soft ink wash so the notebook grid gently shows underneath */}
        <rect x={x1} y={y1} width={innerW} height={innerH} rx={4} fill={fillWash} />

        {/* Primary diagonal ballpoint-pen hatching */}
        {primaryHatch.map((line, i) => (
          <line
            key={`p-${i}`}
            x1={line.ax}
            y1={line.ay}
            x2={line.bx}
            y2={line.by}
            stroke={inkColor}
            strokeWidth={hatchWidth}
            strokeLinecap="round"
            opacity={variant === 'sunk' ? 0.52 : 0.42}
          />
        ))}

        {/* Counter-diagonal cross-hatching for sunk ships */}
        {crossHatch.map((line, i) => (
          <line
            key={`c-${i}`}
            x1={line.ax}
            y1={line.ay}
            x2={line.bx}
            y2={line.by}
            stroke={inkColor}
            strokeWidth={hatchWidth * 0.9}
            strokeLinecap="round"
            opacity={0.38}
          />
        ))}

        {/* Subtle deck separator ticks for multi-deck ships */}
        {Array.from({ length: length - 1 }, (_, i) => {
          const sx = (i + 1) * 100;
          return (
            <line
              key={`sep-${i}`}
              x1={sx}
              y1={y1 + 4}
              x2={sx}
              y2={y2 - 4}
              stroke={inkColor}
              strokeWidth={compact ? 3.5 : 2.5}
              strokeDasharray="10 10"
              opacity={0.45}
            />
          );
        })}

        {/* Hand-drawn double-pass ballpoint pen outline */}
        <path
          d={mainOutline}
          fill="none"
          stroke={inkColor}
          strokeWidth={outlineWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d={secondPass}
          fill="none"
          stroke={inkColor}
          strokeWidth={outlineWidth * 0.55}
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity={0.55}
        />
      </g>
    </svg>
  );
}
