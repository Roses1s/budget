import { type UnoCard, type UnoColor } from '@budget/shared';
import { memo, useLayoutEffect, useRef } from 'react';
import { UnoDeluxeCard, UnoDeluxeCardBack } from './UnoDeluxeCard';

export interface FlightBox {
  /** Center X in viewport coordinates (px) */
  cx: number;
  /** Center Y in viewport coordinates (px) */
  cy: number;
  width: number;
  height: number;
  rotate: number;
}

export interface FlightItem {
  id: string;
  kind: 'card' | 'back';
  card?: UnoCard;
  activeWildColor?: UnoColor;
  from: FlightBox;
  to: FlightBox;
  durationMs: number;
  delayMs?: number;
  /** Optional subtle upward/sideways arc height in px */
  arcY?: number;
  onLand?: () => void;
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

const FlyingCardItem = memo(function FlyingCardItem({
  item,
  onComplete,
}: {
  item: FlightItem;
  onComplete: (id: string) => void;
}) {
  const elRef = useRef<HTMLDivElement | null>(null);
  const doneRef = useRef(false);

  useLayoutEffect(() => {
    const el = elRef.current;
    let cancelled = false;
    const finish = () => {
      if (cancelled || doneRef.current) return;
      doneRef.current = true;
      item.onLand?.();
      onComplete(item.id);
    };

    if (!el || prefersReducedMotion() || typeof el.animate !== 'function') {
      // Defer completion so a combo does not synchronously fire several state updates in layout.
      void Promise.resolve().then(finish);
      return () => {
        cancelled = true;
      };
    }

    const baseWidth = 90;
    const baseHeight = 132;
    const startScale = item.from.width / baseWidth;
    const endScale = item.to.width / baseWidth;
    const midScale = Math.max(startScale, endScale) * 1.07;

    const dx = item.to.cx - item.from.cx;
    const dy = item.to.cy - item.from.cy;
    const arcY = item.arcY ?? -26;
    const midX = item.from.cx + dx * 0.48;
    const midY = item.from.cy + dy * 0.45 + arcY;
    const midRot = (item.from.rotate + item.to.rotate) * 0.5 + (dx >= 0 ? 4 : -4);

    const startLeft = item.from.cx - baseWidth / 2;
    const startTop = item.from.cy - baseHeight / 2;

    const anim = el.animate(
      [
        {
          transform: `translate3d(${startLeft}px, ${startTop}px, 0) scale(${startScale}) rotate(${item.from.rotate}deg)`,
          opacity: 0.96,
        },
        {
          transform: `translate3d(${midX - baseWidth / 2}px, ${midY - baseHeight / 2}px, 0) scale(${midScale}) rotate(${midRot}deg)`,
          opacity: 1,
          offset: 0.48,
        },
        {
          transform: `translate3d(${item.to.cx - baseWidth / 2}px, ${item.to.cy - baseHeight / 2}px, 0) scale(${endScale}) rotate(${item.to.rotate}deg)`,
          opacity: item.kind === 'back' ? 0.88 : 1,
        },
      ],
      {
        duration: item.durationMs,
        delay: item.delayMs ?? 0,
        easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
        fill: 'both',
      },
    );

    const safetyTimer = window.setTimeout(finish, item.durationMs + (item.delayMs ?? 0) + 90);
    anim.onfinish = () => {
      window.clearTimeout(safetyTimer);
      finish();
    };
    anim.oncancel = () => {
      // A canceled flight is not a landing, but remove it if the browser cancels it while mounted.
      window.clearTimeout(safetyTimer);
      if (!cancelled && !doneRef.current) {
        doneRef.current = true;
        onComplete(item.id);
      }
    };

    return () => {
      cancelled = true;
      window.clearTimeout(safetyTimer);
      anim.onfinish = null;
      anim.oncancel = null;
      anim.cancel();
    };
  }, [item, onComplete]);

  return (
    <div
      ref={elRef}
      aria-hidden="true"
      className="pointer-events-none fixed left-0 top-0 z-[46] will-change-transform"
      style={{
        transform: `translate3d(${item.from.cx - 45}px, ${item.from.cy - 66}px, 0) scale(${item.from.width / 90})`,
      }}
    >
      {item.kind === 'card' && item.card ? (
        <UnoDeluxeCard
          card={item.card}
          size="lg"
          activeWildColor={item.card.color === 'wild' ? item.activeWildColor : undefined}
        />
      ) : (
        <UnoDeluxeCardBack size="lg" />
      )}
    </div>
  );
});

export function UnoDeluxeFlightLayer({
  flights,
  onComplete,
}: {
  flights: FlightItem[];
  onComplete: (id: string) => void;
}) {
  if (flights.length === 0) return null;
  return (
    <>
      {flights.map((item) => (
        <FlyingCardItem key={item.id} item={item} onComplete={onComplete} />
      ))}
    </>
  );
}
