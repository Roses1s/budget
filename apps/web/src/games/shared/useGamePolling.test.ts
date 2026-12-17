import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CONNECTED_POLL_MS,
  DEFAULT_DISCONNECTED_POLL_MS,
  resolveGamePollInterval,
} from './useGamePolling';

interface SampleData {
  active: boolean;
  waiting: boolean;
}

const opts = {
  hasActive: (d: SampleData) => d.active,
  isWaitingForPartner: (d: SampleData) => d.waiting,
};

describe('resolveGamePollInterval', () => {
  it('returns false when data is missing or there are no active matches', () => {
    expect(resolveGamePollInterval(undefined, 'offline', opts)).toBe(false);
    expect(resolveGamePollInterval(undefined, 'connected', opts)).toBe(false);
    expect(resolveGamePollInterval({ active: false, waiting: true }, 'offline', opts)).toBe(false);
    expect(resolveGamePollInterval({ active: false, waiting: true }, 'connected', opts)).toBe(
      false,
    );
  });

  it('polls at disconnectedIntervalMs whenever WebSocket is not connected and a match is active', () => {
    expect(resolveGamePollInterval({ active: true, waiting: false }, 'offline', opts)).toBe(
      DEFAULT_DISCONNECTED_POLL_MS,
    );
    expect(resolveGamePollInterval({ active: true, waiting: true }, 'connecting', opts)).toBe(
      DEFAULT_DISCONNECTED_POLL_MS,
    );
    expect(
      resolveGamePollInterval({ active: true, waiting: false }, 'offline', {
        ...opts,
        disconnectedIntervalMs: 3_500,
      }),
    ).toBe(3_500);
  });

  it('polls at connectedIntervalMs only when waiting for partner while WebSocket is connected', () => {
    expect(resolveGamePollInterval({ active: true, waiting: true }, 'connected', opts)).toBe(
      DEFAULT_CONNECTED_POLL_MS,
    );
    expect(
      resolveGamePollInterval({ active: true, waiting: true }, 'connected', {
        ...opts,
        connectedIntervalMs: 8_000,
      }),
    ).toBe(8_000);
    expect(resolveGamePollInterval({ active: true, waiting: false }, 'connected', opts)).toBe(
      false,
    );
  });
});
