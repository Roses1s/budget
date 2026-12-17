import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';

export type DeluxeEffectKind = 'play' | 'shockwave' | 'wild' | 'uno' | 'confetti';

export interface UnoDeluxeEffectsHandle {
  emit: (kind: DeluxeEffectKind, hexColor?: string) => void;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  decay: number;
  gravity: number;
  rotation: number;
  vRot: number;
  shape: 'circle' | 'rect' | 'spark';
}

interface ShockRing {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  alpha: number;
  lineWidth: number;
}

const CONFETTI_COLORS = ['#ef4444', '#facc15', '#22c55e', '#3b82f6', '#a855f7', '#ffffff'];

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Прозрачный Canvas 2D слой спецэффектов (60 FPS, 0% CPU в простое — rAF останавливается автоматически).
 */
export const UnoDeluxeEffectsCanvas = forwardRef<UnoDeluxeEffectsHandle, { enabled?: boolean }>(
  function UnoDeluxeEffectsCanvas({ enabled = true }, ref) {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const particlesRef = useRef<Particle[]>([]);
    const ringsRef = useRef<ShockRing[]>([]);
    const rafRef = useRef<number | null>(null);
    const enabledRef = useRef(enabled);
    enabledRef.current = enabled;

    const startLoop = () => {
      if (rafRef.current !== null) return;

      const step = () => {
        const canvas = canvasRef.current;
        if (!canvas) {
          rafRef.current = null;
          return;
        }
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          rafRef.current = null;
          return;
        }

        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const w = canvas.clientWidth;
        const h = canvas.clientHeight;
        if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
          canvas.width = Math.round(w * dpr);
          canvas.height = Math.round(h * dpr);
        }

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);

        // Update & draw shockwave rings
        const nextRings: ShockRing[] = [];
        for (const r of ringsRef.current) {
          r.radius += (r.maxRadius - r.radius) * 0.14 + 2.4;
          r.alpha *= 0.91;
          r.lineWidth *= 0.95;
          if (r.alpha > 0.025 && r.radius < r.maxRadius) {
            ctx.save();
            ctx.globalAlpha = r.alpha;
            ctx.strokeStyle = r.color;
            ctx.lineWidth = Math.max(1, r.lineWidth);
            ctx.beginPath();
            ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
            nextRings.push(r);
          }
        }
        ringsRef.current = nextRings;

        // Update & draw particles
        const nextParticles: Particle[] = [];
        for (const p of particlesRef.current) {
          p.x += p.vx;
          p.y += p.vy;
          p.vy += p.gravity;
          p.vx *= 0.985;
          p.alpha -= p.decay;
          p.rotation += p.vRot;

          if (p.alpha > 0.02 && p.y < h + 40) {
            ctx.save();
            ctx.globalAlpha = Math.max(0, Math.min(1, p.alpha));
            ctx.translate(p.x, p.y);
            ctx.rotate(p.rotation);
            ctx.fillStyle = p.color;

            if (p.shape === 'circle') {
              ctx.beginPath();
              ctx.arc(0, 0, p.size, 0, Math.PI * 2);
              ctx.fill();
            } else if (p.shape === 'spark') {
              ctx.fillRect(-p.size * 1.4, -p.size * 0.35, p.size * 2.8, p.size * 0.7);
            } else {
              ctx.fillRect(-p.size * 0.7, -p.size * 0.45, p.size * 1.4, p.size * 0.9);
            }
            ctx.restore();
            nextParticles.push(p);
          }
        }
        particlesRef.current = nextParticles;

        if (ringsRef.current.length > 0 || particlesRef.current.length > 0) {
          rafRef.current = window.requestAnimationFrame(step);
        } else {
          ctx.clearRect(0, 0, w, h);
          rafRef.current = null;
        }
      };

      rafRef.current = window.requestAnimationFrame(step);
    };

    useImperativeHandle(ref, () => ({
      emit(kind: DeluxeEffectKind, hexColor = '#facc15') {
        if (!enabledRef.current || prefersReducedMotion()) return;
        const canvas = canvasRef.current;
        if (!canvas) return;

        const w = canvas.clientWidth || window.innerWidth;
        const h = canvas.clientHeight || window.innerHeight;
        const cx = w * 0.56; // Center-right around discard pile
        const cy = h * 0.47;

        if (kind === 'play') {
          ringsRef.current.push({
            x: cx,
            y: cy,
            radius: 26,
            maxRadius: 105,
            color: hexColor,
            alpha: 0.65,
            lineWidth: 4,
          });
          for (let i = 0; i < 14; i++) {
            const angle = (Math.PI * 2 * i) / 14 + (Math.random() - 0.5) * 0.3;
            const speed = 2.2 + Math.random() * 3.4;
            particlesRef.current.push({
              x: cx,
              y: cy,
              vx: Math.cos(angle) * speed,
              vy: Math.sin(angle) * speed,
              size: 2.5 + Math.random() * 2.5,
              color: i % 3 === 0 ? '#ffffff' : hexColor,
              alpha: 0.95,
              decay: 0.032,
              gravity: 0.04,
              rotation: angle,
              vRot: 0.08,
              shape: 'spark',
            });
          }
        } else if (kind === 'shockwave') {
          ringsRef.current.push(
            {
              x: w * 0.5,
              y: cy,
              radius: 22,
              maxRadius: Math.min(w, h) * 0.62,
              color: hexColor,
              alpha: 0.9,
              lineWidth: 8,
            },
            {
              x: w * 0.5,
              y: cy,
              radius: 10,
              maxRadius: Math.min(w, h) * 0.42,
              color: '#ffffff',
              alpha: 0.75,
              lineWidth: 4,
            },
          );
          for (let i = 0; i < 34; i++) {
            const angle = Math.random() * Math.PI * 2;
            const speed = 3.2 + Math.random() * 6.5;
            particlesRef.current.push({
              x: w * 0.5,
              y: cy,
              vx: Math.cos(angle) * speed,
              vy: Math.sin(angle) * speed,
              size: 3 + Math.random() * 3.5,
              color: i % 4 === 0 ? '#ffffff' : hexColor,
              alpha: 1,
              decay: 0.022,
              gravity: 0.08,
              rotation: angle,
              vRot: (Math.random() - 0.5) * 0.25,
              shape: i % 2 === 0 ? 'spark' : 'circle',
            });
          }
        } else if (kind === 'wild') {
          const wildColors = ['#ef4444', '#facc15', '#22c55e', '#3b82f6'];
          ringsRef.current.push(
            {
              x: w * 0.5,
              y: cy,
              radius: 20,
              maxRadius: Math.min(w, h) * 0.55,
              color: hexColor,
              alpha: 0.9,
              lineWidth: 7,
            },
            {
              x: w * 0.5,
              y: cy,
              radius: 36,
              maxRadius: Math.min(w, h) * 0.36,
              color: '#ffffff',
              alpha: 0.6,
              lineWidth: 3,
            },
          );
          for (let i = 0; i < 36; i++) {
            const angle = (Math.PI * 2 * i) / 36 + Math.random() * 0.15;
            const speed = 2.8 + Math.random() * 5.2;
            particlesRef.current.push({
              x: w * 0.5,
              y: cy,
              vx: Math.cos(angle) * speed,
              vy: Math.sin(angle) * speed,
              size: 3 + Math.random() * 3.5,
              color: i % 2 === 0 ? hexColor : wildColors[i % wildColors.length]!,
              alpha: 1,
              decay: 0.02,
              gravity: 0.05,
              rotation: angle,
              vRot: 0.14,
              shape: 'circle',
            });
          }
        } else if (kind === 'uno') {
          ringsRef.current.push(
            {
              x: w * 0.5,
              y: h * 0.52,
              radius: 20,
              maxRadius: Math.min(w, h) * 0.65,
              color: '#f59e0b',
              alpha: 0.95,
              lineWidth: 8,
            },
            {
              x: w * 0.5,
              y: h * 0.52,
              radius: 12,
              maxRadius: Math.min(w, h) * 0.45,
              color: '#ef4444',
              alpha: 0.85,
              lineWidth: 5,
            },
          );
          for (let i = 0; i < 42; i++) {
            const angle = Math.random() * Math.PI * 2;
            const speed = 3 + Math.random() * 6.2;
            particlesRef.current.push({
              x: w * 0.5,
              y: h * 0.52,
              vx: Math.cos(angle) * speed,
              vy: Math.sin(angle) * speed,
              size: 3.5 + Math.random() * 3,
              color: i % 3 === 0 ? '#fef08a' : i % 2 === 0 ? '#f97316' : '#ef4444',
              alpha: 1,
              decay: 0.019,
              gravity: 0.06,
              rotation: angle,
              vRot: 0.18,
              shape: 'spark',
            });
          }
        } else if (kind === 'confetti') {
          for (let i = 0; i < 85; i++) {
            const fromLeft = i % 2 === 0;
            particlesRef.current.push({
              x: fromLeft
                ? w * 0.15 + Math.random() * w * 0.25
                : w * 0.6 + Math.random() * w * 0.25,
              y: h * 0.35 + (Math.random() - 0.5) * 80,
              vx: (Math.random() - 0.5) * 9,
              vy: -5 - Math.random() * 7.5,
              size: 5 + Math.random() * 4.5,
              color: CONFETTI_COLORS[i % CONFETTI_COLORS.length]!,
              alpha: 1,
              decay: 0.0085,
              gravity: 0.19,
              rotation: Math.random() * Math.PI * 2,
              vRot: (Math.random() - 0.5) * 0.26,
              shape: 'rect',
            });
          }
        }

        startLoop();
      },
    }));

    useEffect(() => {
      return () => {
        if (rafRef.current !== null) {
          window.cancelAnimationFrame(rafRef.current);
          rafRef.current = null;
        }
      };
    }, []);

    return (
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-[45] h-full w-full"
      />
    );
  },
);
