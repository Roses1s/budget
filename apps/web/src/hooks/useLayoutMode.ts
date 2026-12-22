import { useEffect, useState } from 'react';

export type LayoutMode = 'mobile' | 'tablet' | 'desktop';

export function resolveLayoutMode(width: number): LayoutMode {
  if (width < 768) return 'mobile';
  if (width < 1024) return 'tablet';
  return 'desktop';
}

function detectLayoutMode(): LayoutMode {
  if (typeof window === 'undefined') return 'desktop';
  return resolveLayoutMode(window.innerWidth);
}

export function useLayoutMode(): LayoutMode {
  const [mode, setMode] = useState<LayoutMode>(detectLayoutMode);

  useEffect(() => {
    const handleChange = () => {
      const next = detectLayoutMode();
      setMode((prev) => (prev === next ? prev : next));
    };
    const mqMobile = window.matchMedia('(max-width: 767px)');
    const mqDesktop = window.matchMedia('(min-width: 1024px)');

    handleChange();
    mqMobile.addEventListener('change', handleChange);
    mqDesktop.addEventListener('change', handleChange);

    return () => {
      mqMobile.removeEventListener('change', handleChange);
      mqDesktop.removeEventListener('change', handleChange);
    };
  }, []);

  return mode;
}
