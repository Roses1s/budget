import { beforeEach, describe, expect, it } from 'vitest';
import {
  CLIENT_APP_VERSION,
  computeUpdateKey,
  isVersionDifferent,
  shouldSuppressVersionBanner,
  useAppUpdateStore,
} from './appUpdate';

describe('appUpdate helpers & store', () => {
  beforeEach(() => {
    useAppUpdateStore.getState().reset();
  });

  it('detects version differences cleanly and ignores empty/placeholder versions', () => {
    expect(isVersionDifferent('1.12.0', '1.12.0')).toBe(false);
    expect(isVersionDifferent(' 1.12.0 ', '1.12.0')).toBe(false);
    expect(isVersionDifferent('1.12.0', '1.12.1')).toBe(true);
    expect(isVersionDifferent('0.0.0', '1.12.0')).toBe(false);
    expect(isVersionDifferent('1.12.0', '')).toBe(false);
  });

  it('suppresses repeated banner for already-reloaded version but allows newer releases', () => {
    expect(shouldSuppressVersionBanner('1.13.0', '1.13.0')).toBe(true);
    expect(shouldSuppressVersionBanner('1.13.1', '1.13.0')).toBe(false);
    expect(shouldSuppressVersionBanner('1.13.0', null)).toBe(false);
  });

  it('computes deterministic update keys for SW waiting and version mismatches', () => {
    expect(
      computeUpdateKey({ swWaiting: false, serverVersion: '1.12.0', clientVersion: '1.12.0' }),
    ).toBeNull();
    expect(
      computeUpdateKey({ swWaiting: true, serverVersion: '1.12.0', clientVersion: '1.12.0' }),
    ).toBe('sw:waiting');
    expect(
      computeUpdateKey({ swWaiting: false, serverVersion: '1.13.0', clientVersion: '1.12.0' }),
    ).toBe('ver:1.13.0');
    expect(
      computeUpdateKey({ swWaiting: true, serverVersion: '1.13.0', clientVersion: '1.12.0' }),
    ).toBe('sw:1.13.0');
  });

  it('dismisses only the current update and re-shows when a newer release arrives', () => {
    const store = useAppUpdateStore.getState();

    // 1) First update detected via SW waiting
    store.markSwWaiting();
    expect(useAppUpdateStore.getState().updateKey).toBe('sw:waiting');
    expect(useAppUpdateStore.getState().dismissedKey).toBeNull();

    // 2) User dismisses the banner
    useAppUpdateStore.getState().dismissBanner();
    expect(useAppUpdateStore.getState().dismissedKey).toBe('sw:waiting');

    // 3) Later a newer version arrives -> updateKey changes -> banner becomes visible again
    const nextVersion = `${CLIENT_APP_VERSION}-next`;
    const changed = useAppUpdateStore
      .getState()
      .recordServerVersion(nextVersion, { allowInDev: true });
    expect(changed).toBe(true);
    const updated = useAppUpdateStore.getState();
    expect(updated.updateKey).toBe(`sw:${nextVersion}`);
    expect(updated.updateKey).not.toBe(updated.dismissedKey);
  });
});
