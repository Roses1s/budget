import { useEffect, useState } from 'react';

export type LayoutMode = 'mobile' | 'tablet' | 'desktop';

function detectLayoutMode(): LayoutMode {
  if (typeof window === 'undefined') return 'desktop';
  const width = window.innerWidth;
  const isCoarse = window.matchMedia('(pointer: coarse)').matches;

  if (width < 768) return 'mobile';
  if (width < 1024) return 'tablet';
  // Even on large coarse-pointer devices >= 1024px, desktop shell is fine;
  // narrow coarse devices stay in mobile/tablet.
  if (isCoarse && width < 900) return 'mobile';
  return 'desktop';
}

export function useLayoutMode(): LayoutMode {
  const [mode, setMode] = useState<LayoutMode>(detectLayoutMode);

  useEffect(() => {
    const handleChange = () => setMode(detectLayoutMode());
    const mqMobile = window.matchMedia('(max-width: 767px)');
    const mqDesktop = window.matchMedia('(min-width: 1024px)');
    const mqPointer = window.matchMedia('(pointer: coarse)');

    window.addEventListener('resize', handleChange);
    mqMobile.addEventListener('change', handleChange);
    mqDesktop.addEventListener('change', handleChange);
    mqPointer.addEventListener('change', handleChange);

    return () => {
      window.removeEventListener('resize', handleChange);
      mqMobile.removeEventListener('change', handleChange);
      mqDesktop.removeEventListener('change', handleChange);
      mqPointer.removeEventListener('change', handleChange);
    };
  }, []);

  return mode;
}
