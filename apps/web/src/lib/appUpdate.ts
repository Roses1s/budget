import { create } from 'zustand';

const RELOADED_VERSION_KEY = 'budget_reloaded_app_version';
const CHECK_THROTTLE_MS = 45_000;
const PERIODIC_CHECK_MS = 15 * 60_000;
const RELOAD_FALLBACK_TIMEOUT_MS = 1_500;

export const CLIENT_APP_VERSION: string =
  typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '0.0.0';

export function isVersionDifferent(clientVersion: string, serverVersion: string): boolean {
  const c = clientVersion.trim();
  const s = serverVersion.trim();
  if (!c || !s || c === '0.0.0') return false;
  return c !== s;
}

export function shouldSuppressVersionBanner(
  serverVersion: string,
  lastReloadedVersion: string | null,
): boolean {
  const s = serverVersion.trim();
  if (!s) return false;
  return lastReloadedVersion?.trim() === s;
}

export function computeUpdateKey(params: {
  swWaiting: boolean;
  serverVersion: string | null;
  clientVersion: string;
}): string | null {
  const { swWaiting, serverVersion, clientVersion } = params;
  const hasVersionDiff = serverVersion ? isVersionDifferent(clientVersion, serverVersion) : false;
  if (swWaiting) {
    return hasVersionDiff && serverVersion ? `sw:${serverVersion.trim()}` : 'sw:waiting';
  }
  if (hasVersionDiff && serverVersion) {
    return `ver:${serverVersion.trim()}`;
  }
  return null;
}

function readReloadedVersion(): string | null {
  try {
    return window.sessionStorage.getItem(RELOADED_VERSION_KEY);
  } catch {
    return null;
  }
}

function writeReloadedVersion(version: string | null): void {
  if (!version) return;
  try {
    window.sessionStorage.setItem(RELOADED_VERSION_KEY, version.trim());
  } catch {
    // ignore storage errors
  }
}

export type CheckResultStatus = 'idle' | 'up-to-date' | 'update-found' | 'error';

export interface AppUpdateState {
  swWaiting: boolean;
  detectedVersion: string | null;
  updateKey: string | null;
  dismissedKey: string | null;
  isApplying: boolean;
  isChecking: boolean;
  lastCheckResult: CheckResultStatus;
  markSwWaiting: () => void;
  recordServerVersion: (
    serverVersion: string | null | undefined,
    options?: { allowInDev?: boolean },
  ) => boolean;
  dismissBanner: () => void;
  setApplying: (applying: boolean) => void;
  setChecking: (checking: boolean) => void;
  setLastCheckResult: (result: CheckResultStatus) => void;
  reset: () => void;
}

export const useAppUpdateStore = create<AppUpdateState>((set, get) => ({
  swWaiting: false,
  detectedVersion: null,
  updateKey: null,
  dismissedKey: null,
  isApplying: false,
  isChecking: false,
  lastCheckResult: 'idle',

  markSwWaiting: () => {
    const state = get();
    const nextKey = computeUpdateKey({
      swWaiting: true,
      serverVersion: state.detectedVersion,
      clientVersion: CLIENT_APP_VERSION,
    });
    set({
      swWaiting: true,
      updateKey: nextKey,
      lastCheckResult: 'update-found',
    });
  },

  recordServerVersion: (serverVersion, options) => {
    if (!serverVersion) return false;
    const isDev = typeof import.meta !== 'undefined' && import.meta.env?.DEV === true;
    if (isDev && !options?.allowInDev) return false;

    const trimmed = serverVersion.trim();
    if (!isVersionDifferent(CLIENT_APP_VERSION, trimmed)) {
      return false;
    }

    const state = get();
    // If we already reloaded once for this exact version and SW is not waiting, avoid nagging loop
    if (!state.swWaiting && shouldSuppressVersionBanner(trimmed, readReloadedVersion())) {
      return false;
    }

    const nextKey = computeUpdateKey({
      swWaiting: state.swWaiting,
      serverVersion: trimmed,
      clientVersion: CLIENT_APP_VERSION,
    });

    set({
      detectedVersion: trimmed,
      updateKey: nextKey,
      lastCheckResult: 'update-found',
    });
    return true;
  },

  dismissBanner: () => {
    const { updateKey } = get();
    if (!updateKey) return;
    set({ dismissedKey: updateKey });
  },

  setApplying: (isApplying) => set({ isApplying }),
  setChecking: (isChecking) => set({ isChecking }),
  setLastCheckResult: (lastCheckResult) => set({ lastCheckResult }),

  reset: () =>
    set({
      swWaiting: false,
      detectedVersion: null,
      updateKey: null,
      dismissedKey: null,
      isApplying: false,
      isChecking: false,
      lastCheckResult: 'idle',
    }),
}));

let watcherInitialized = false;
let swRegistration: ServiceWorkerRegistration | null = null;
let lastCheckAt = 0;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | undefined> {
  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(undefined);
      }
    }, ms);
    promise
      .then((val) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(val);
        }
      })
      .catch(() => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(undefined);
        }
      });
  });
}

async function fetchServerHealthVersion(): Promise<string | null> {
  try {
    const res = await fetch('/api/health', {
      method: 'GET',
      cache: 'no-store',
      credentials: 'same-origin',
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { version?: unknown };
    return typeof data.version === 'string' ? data.version : null;
  } catch {
    return null;
  }
}

export function reportServerVersion(serverVersion: string | null | undefined): void {
  const changed = useAppUpdateStore.getState().recordServerVersion(serverVersion);
  if (changed && swRegistration) {
    void swRegistration.update().catch(() => {
      // ignore SW update check error
    });
  }
}

export async function checkForAppUpdate(options?: {
  force?: boolean;
  silent?: boolean;
  /** Skip fetching `/api/health` when the caller already invalidated the health query. */
  skipHealth?: boolean;
}): Promise<CheckResultStatus> {
  const now = Date.now();
  if (!options?.force && now - lastCheckAt < CHECK_THROTTLE_MS) {
    const existing = useAppUpdateStore.getState().updateKey;
    return existing ? 'update-found' : 'up-to-date';
  }
  lastCheckAt = now;

  const store = useAppUpdateStore.getState();
  if (!options?.silent) {
    store.setChecking(true);
  }

  try {
    if (swRegistration) {
      try {
        await withTimeout(swRegistration.update(), 4_000);
        if (swRegistration.waiting && navigator.serviceWorker?.controller) {
          useAppUpdateStore.getState().markSwWaiting();
        }
      } catch {
        // SW update might fail while offline; fall through to health check
      }
    }

    if (!options?.skipHealth) {
      const serverVersion = await withTimeout(fetchServerHealthVersion(), 4_000);
      if (serverVersion) {
        useAppUpdateStore.getState().recordServerVersion(serverVersion);
      }
    }

    const found = useAppUpdateStore.getState().updateKey !== null;
    const result: CheckResultStatus = found ? 'update-found' : 'up-to-date';
    if (!options?.silent) {
      useAppUpdateStore.getState().setLastCheckResult(result);
    }
    return result;
  } catch {
    if (!options?.silent) {
      useAppUpdateStore.getState().setLastCheckResult('error');
    }
    return 'error';
  } finally {
    if (!options?.silent) {
      useAppUpdateStore.getState().setChecking(false);
    }
  }
}

function reloadPageNow(): void {
  window.location.reload();
}

export async function applyAppUpdate(): Promise<void> {
  const state = useAppUpdateStore.getState();
  if (state.isApplying) return;
  state.setApplying(true);

  if (state.detectedVersion) {
    writeReloadedVersion(state.detectedVersion);
  }

  let reloaded = false;
  const triggerReloadOnce = () => {
    if (reloaded) return;
    reloaded = true;
    reloadPageNow();
  };

  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    // Quick check in case SW finished installing between version detection and user click
    if (swRegistration && !swRegistration.waiting) {
      await withTimeout(swRegistration.update(), 1_000);
    }

    const waiting = swRegistration?.waiting ?? null;
    if (waiting) {
      navigator.serviceWorker.addEventListener('controllerchange', triggerReloadOnce, {
        once: true,
      });
      setTimeout(triggerReloadOnce, RELOAD_FALLBACK_TIMEOUT_MS);

      try {
        waiting.postMessage({ type: 'SKIP_WAITING' });
      } catch {
        triggerReloadOnce();
      }
      return;
    }
  }

  triggerReloadOnce();
}

function trackInstallingWorker(worker: ServiceWorker | null): void {
  if (!worker) return;
  worker.addEventListener('statechange', () => {
    if (worker.state === 'installed' && navigator.serviceWorker.controller) {
      useAppUpdateStore.getState().markSwWaiting();
    }
  });
}

async function registerServiceWorker(): Promise<void> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  if (typeof import.meta !== 'undefined' && import.meta.env?.DEV) return;

  try {
    const registration = await navigator.serviceWorker.register('/sw.js', {
      scope: '/',
      updateViaCache: 'none',
    });
    swRegistration = registration;

    if (registration.waiting && navigator.serviceWorker.controller) {
      useAppUpdateStore.getState().markSwWaiting();
    }
    if (registration.installing) {
      trackInstallingWorker(registration.installing);
    }

    registration.addEventListener('updatefound', () => {
      trackInstallingWorker(registration.installing);
    });
  } catch {
    // SW registration may fail in private browsing or unsupported environments
  }
}

export function initAppUpdateWatcher(): void {
  if (watcherInitialized || typeof window === 'undefined') return;
  watcherInitialized = true;

  void registerServiceWorker();

  const onVisibleOrFocus = () => {
    if (document.visibilityState === 'visible') {
      void checkForAppUpdate({ silent: true });
    }
  };

  document.addEventListener('visibilitychange', onVisibleOrFocus);
  window.addEventListener('focus', onVisibleOrFocus);
  window.addEventListener('online', () => {
    void checkForAppUpdate({ silent: true });
  });

  window.setInterval(() => {
    if (document.visibilityState === 'visible') {
      void checkForAppUpdate({ silent: true });
    }
  }, PERIODIC_CHECK_MS);
}
