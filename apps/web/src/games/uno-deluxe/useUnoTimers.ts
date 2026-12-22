import { useCallback, useEffect, useMemo, useRef } from 'react';

export type UnoTimerKey =
  | 'shake'
  | 'deckShuffle'
  | 'botStart'
  | 'drawnHighlight'
  | 'drawnOverlay'
  | 'callout'
  | 'deal'
  | 'reactionBubble'
  | 'summary'
  | 'dragSpring';

export type UnoRafKey = 'shake' | 'drawnHighlight' | 'deckShuffle';

/**
 * Централизованный реестр `setTimeout` и `requestAnimationFrame` для стола УНО.
 * Автоматически отменяет все активные таймеры и кадры (включая вложенные `rAF` и
 * одноразовые таймеры после свайпа) при размонтировании компонента.
 */
export function createUnoTimerRegistry() {
  const namedTimeouts = new Map<UnoTimerKey, number>();
  const namedRafs = new Map<UnoRafKey, number>();
  const oneShotTimeouts = new Set<number>();
  let disposed = false;

  const clearNamedTimeout = (key: UnoTimerKey) => {
    const id = namedTimeouts.get(key);
    if (id !== undefined) {
      window.clearTimeout(id);
      namedTimeouts.delete(key);
    }
  };

  const setNamedTimeout = (key: UnoTimerKey, cb: () => void, ms: number) => {
    clearNamedTimeout(key);
    if (disposed) return;
    const id = window.setTimeout(() => {
      namedTimeouts.delete(key);
      if (!disposed) cb();
    }, ms);
    namedTimeouts.set(key, id);
  };

  const clearNamedRaf = (key: UnoRafKey) => {
    const id = namedRafs.get(key);
    if (id !== undefined) {
      window.cancelAnimationFrame(id);
      namedRafs.delete(key);
    }
  };

  const setNamedRaf = (key: UnoRafKey, cb: () => void) => {
    clearNamedRaf(key);
    if (disposed) return;
    const id = window.requestAnimationFrame(() => {
      namedRafs.delete(key);
      if (!disposed) cb();
    });
    namedRafs.set(key, id);
  };

  const scheduleTimeout = (cb: () => void, ms: number) => {
    if (disposed) return;
    const id = window.setTimeout(() => {
      oneShotTimeouts.delete(id);
      if (!disposed) cb();
    }, ms);
    oneShotTimeouts.add(id);
  };

  const clearAll = () => {
    disposed = true;
    for (const id of namedTimeouts.values()) window.clearTimeout(id);
    namedTimeouts.clear();
    for (const id of namedRafs.values()) window.cancelAnimationFrame(id);
    namedRafs.clear();
    for (const id of oneShotTimeouts) window.clearTimeout(id);
    oneShotTimeouts.clear();
  };

  return {
    setNamedTimeout,
    clearNamedTimeout,
    setNamedRaf,
    clearNamedRaf,
    scheduleTimeout,
    clearAll,
  };
}

export function useUnoTimers() {
  const registryRef = useRef<ReturnType<typeof createUnoTimerRegistry> | null>(null);
  if (registryRef.current === null) {
    registryRef.current = createUnoTimerRegistry();
  }

  useEffect(() => {
    // React StrictMode can run setup → cleanup → setup without a real remount.
    if (registryRef.current === null) {
      registryRef.current = createUnoTimerRegistry();
    }
    return () => {
      // Clear the latest registry, including one recreated by clearAll during this mount.
      registryRef.current?.clearAll();
      registryRef.current = null;
    };
  }, []);

  const setNamedTimeout = useCallback((key: UnoTimerKey, cb: () => void, ms: number) => {
    registryRef.current?.setNamedTimeout(key, cb, ms);
  }, []);

  const clearNamedTimeout = useCallback((key: UnoTimerKey) => {
    registryRef.current?.clearNamedTimeout(key);
  }, []);

  const setNamedRaf = useCallback((key: UnoRafKey, cb: () => void) => {
    registryRef.current?.setNamedRaf(key, cb);
  }, []);

  const clearNamedRaf = useCallback((key: UnoRafKey) => {
    registryRef.current?.clearNamedRaf(key);
  }, []);

  const scheduleTimeout = useCallback((cb: () => void, ms: number) => {
    registryRef.current?.scheduleTimeout(cb, ms);
  }, []);

  const clearAll = useCallback(() => {
    const current = registryRef.current;
    if (!current) return;
    current.clearAll();
    if (registryRef.current === current) registryRef.current = createUnoTimerRegistry();
  }, []);

  return useMemo(
    () => ({
      setNamedTimeout,
      clearNamedTimeout,
      setNamedRaf,
      clearNamedRaf,
      scheduleTimeout,
      clearAll,
    }),
    [setNamedTimeout, clearNamedTimeout, setNamedRaf, clearNamedRaf, scheduleTimeout, clearAll],
  );
}
