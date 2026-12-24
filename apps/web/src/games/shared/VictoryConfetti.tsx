import './game-animations.css';
import type { CSSProperties } from 'react';

interface ConfettiSpec {
  left: string;
  x: string;
  y: string;
  r: string;
  d: string;
  delay: string;
  color: string;
  w: number;
  h: number;
}

const PIECES: readonly ConfettiSpec[] = [
  {
    left: '14%',
    x: '-26px',
    y: '130px',
    r: '-220deg',
    d: '1120ms',
    delay: '0ms',
    color: '#f59e0b',
    w: 6,
    h: 10,
  },
  {
    left: '22%',
    x: '18px',
    y: '150px',
    r: '190deg',
    d: '1240ms',
    delay: '60ms',
    color: '#10b981',
    w: 7,
    h: 7,
  },
  {
    left: '30%',
    x: '-16px',
    y: '165px',
    r: '260deg',
    d: '1180ms',
    delay: '30ms',
    color: '#3b82f6',
    w: 5,
    h: 9,
  },
  {
    left: '38%',
    x: '24px',
    y: '140px',
    r: '-180deg',
    d: '1080ms',
    delay: '90ms',
    color: '#ec4899',
    w: 6,
    h: 6,
  },
  {
    left: '46%',
    x: '-12px',
    y: '175px',
    r: '310deg',
    d: '1300ms',
    delay: '15ms',
    color: '#f97316',
    w: 6,
    h: 10,
  },
  {
    left: '54%',
    x: '14px',
    y: '170px',
    r: '-290deg',
    d: '1220ms',
    delay: '45ms',
    color: '#8b5cf6',
    w: 7,
    h: 6,
  },
  {
    left: '62%',
    x: '-22px',
    y: '145px',
    r: '210deg',
    d: '1150ms',
    delay: '80ms',
    color: '#22c55e',
    w: 5,
    h: 10,
  },
  {
    left: '70%',
    x: '20px',
    y: '160px',
    r: '-240deg',
    d: '1260ms',
    delay: '20ms',
    color: '#eab308',
    w: 6,
    h: 7,
  },
  {
    left: '78%',
    x: '-18px',
    y: '148px',
    r: '175deg',
    d: '1100ms',
    delay: '110ms',
    color: '#06b6d4',
    w: 6,
    h: 9,
  },
  {
    left: '86%',
    x: '26px',
    y: '132px',
    r: '-205deg',
    d: '1200ms',
    delay: '50ms',
    color: '#f43f5e',
    w: 7,
    h: 7,
  },
  {
    left: '19%',
    x: '10px',
    y: '118px',
    r: '145deg',
    d: '980ms',
    delay: '140ms',
    color: '#6366f1',
    w: 5,
    h: 8,
  },
  {
    left: '34%',
    x: '-28px',
    y: '125px',
    r: '-165deg',
    d: '1050ms',
    delay: '120ms',
    color: '#14b8a6',
    w: 6,
    h: 6,
  },
  {
    left: '50%',
    x: '4px',
    y: '188px',
    r: '340deg',
    d: '1360ms',
    delay: '70ms',
    color: '#fbbf24',
    w: 6,
    h: 11,
  },
  {
    left: '66%',
    x: '28px',
    y: '126px',
    r: '-250deg',
    d: '1020ms',
    delay: '130ms',
    color: '#fb7185',
    w: 5,
    h: 8,
  },
  {
    left: '81%',
    x: '-10px',
    y: '120px',
    r: '230deg',
    d: '1000ms',
    delay: '150ms',
    color: '#34d399',
    w: 6,
    h: 6,
  },
];

/** Лёгкий CSS-салют при победе. Автоматически скрывается при prefers-reduced-motion: reduce. */
export function VictoryConfetti() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 top-0 h-52 overflow-hidden rounded-t-3xl"
    >
      {PIECES.map((p, idx) => (
        <span
          key={idx}
          className="animate-confetti-piece absolute -top-2 rounded-[2px]"
          style={
            {
              left: p.left,
              width: `${p.w}px`,
              height: `${p.h}px`,
              backgroundColor: p.color,
              '--cf-x': p.x,
              '--cf-y': p.y,
              '--cf-r': p.r,
              '--cf-d': p.d,
              '--cf-delay': p.delay,
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}
