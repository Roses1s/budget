// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useUnoTableSettings } from './useUnoTableSettings';

const soundMock = vi.hoisted(() => ({ playDeluxeSound: vi.fn() }));
vi.mock('./sound', () => soundMock);
vi.mock('../../lib/haptics', () => ({ triggerHaptic: vi.fn() }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  window.localStorage.clear();
});

beforeEach(() => {
  window.localStorage.clear();
});

describe('useUnoTableSettings', () => {
  it('updates and persists theme, sound, and bot speed preferences', () => {
    window.localStorage.setItem('tv-games-sound', '0');
    const setTableNotice = vi.fn();
    const { result } = renderHook(() => useUnoTableSettings({ setTableNotice }));

    expect(result.current.tableTheme).toBe('felt');
    expect(result.current.soundEnabled).toBe(false);
    expect(result.current.botSpeed).toBe(1);

    act(() => {
      result.current.cycleTheme();
      result.current.toggleSound();
      result.current.toggleBotSpeed();
    });

    expect(result.current.tableTheme).toBe('neon');
    expect(result.current.soundEnabled).toBe(true);
    expect(result.current.botSpeed).toBe(2);
    expect(result.current.soundEnabledRef.current).toBe(true);
    expect(window.localStorage.getItem('tv-uno-theme')).toBe('neon');
    expect(window.localStorage.getItem('tv-games-sound')).toBe('1');
    expect(window.localStorage.getItem('tv-uno-bot-speed')).toBe('2');
    expect(setTableNotice).toHaveBeenCalledWith('Тема стола: Неон');
    expect(setTableNotice).toHaveBeenCalledWith('Скорость бота: 2× (быстро)');
    expect(soundMock.playDeluxeSound).toHaveBeenCalledWith('select', true);
  });
});
