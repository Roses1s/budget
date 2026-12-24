import type { UnoBotReplayStart, UnoBotStep, UnoCard } from '@budget/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  formatCardCount,
  getBotReplayDisplayState,
  getComboColorVariants,
  getSpecialCallout,
  cycleComboFinalColor,
  readBotSpeed,
  readHandSortMode,
  readTableTheme,
  resolveSmartComboStart,
  saveBotSpeed,
  saveHandSortMode,
  saveTableTheme,
  scaleBotDelay,
  sortHandByMode,
  type UnoComboContext,
} from './utils';

const SAMPLE_HAND: UnoCard[] = [
  { id: 'c1', color: 'wild', value: 'wild4' },
  { id: 'c2', color: 'yellow', value: '3' },
  { id: 'c3', color: 'blue', value: '3' },
  { id: 'c4', color: 'red', value: 'skip' },
  { id: 'c5', color: 'green', value: '0' },
];

describe('uno-deluxe utils', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('sorts hand by value and breaks ties alphabetically by color without mutating input', () => {
    const before = SAMPLE_HAND.map((c) => c.id);
    const sorted = sortHandByMode(SAMPLE_HAND, 'value');
    expect(sorted.map((c) => c.id)).toEqual(['c5', 'c3', 'c2', 'c4', 'c1']);
    expect(SAMPLE_HAND.map((c) => c.id)).toEqual(before);
  });

  it('returns callouts for special cards and null for regular/wild cards', () => {
    expect(getSpecialCallout({ id: '1', color: 'wild', value: 'wild4' }, 'blue')).toEqual({
      label: '+4 карты!',
      tone: 'red',
    });
    expect(getSpecialCallout({ id: '2', color: 'green', value: 'draw2' }, 'green')).toEqual({
      label: '+2 карты!',
      tone: 'green',
    });
    expect(getSpecialCallout({ id: '3', color: 'red', value: 'skip' }, 'red')).toEqual({
      label: 'Пропуск!',
      tone: 'red',
    });
    expect(getSpecialCallout({ id: '4', color: 'yellow', value: 'reverse' }, 'yellow')).toEqual({
      label: 'Разворот!',
      tone: 'yellow',
    });
    expect(getSpecialCallout({ id: '5', color: 'blue', value: '7' }, 'blue')).toBeNull();
    expect(getSpecialCallout({ id: '6', color: 'wild', value: 'wild' }, 'red')).toBeNull();
    expect(getSpecialCallout(undefined, 'red')).toBeNull();
  });

  it('migrates legacy UNO settings to tv-uno-* once without losing values', () => {
    const store = new Map<string, string>([
      ['budget:uno-deluxe:theme', 'wood'],
      ['budget:uno-deluxe:sort-mode', 'value'],
      ['budget:uno-deluxe:bot-speed', '2'],
    ]);
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => store.set(key, value),
        removeItem: (key: string) => store.delete(key),
      },
    });

    expect(readTableTheme()).toBe('wood');
    expect(readHandSortMode()).toBe('value');
    expect(readBotSpeed()).toBe(2);
    expect(store.get('tv-uno-theme')).toBe('wood');
    expect(store.get('tv-uno-sort-mode')).toBe('value');
    expect(store.get('tv-uno-bot-speed')).toBe('2');
    expect(store.has('budget:uno-deluxe:theme')).toBe(false);
    expect(store.has('budget:uno-deluxe:sort-mode')).toBe(false);
    expect(store.has('budget:uno-deluxe:bot-speed')).toBe(false);
  });

  it('reads/saves valid table themes and falls back safely on invalid or blocked storage', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, v),
        removeItem: (k: string) => store.delete(k),
      },
    });

    expect(readTableTheme()).toBe('felt');
    saveTableTheme('neon');
    expect(readTableTheme()).toBe('neon');
    saveTableTheme('amoled');
    expect(readTableTheme()).toBe('amoled');

    store.set('tv-uno-theme', 'invalid-theme');
    expect(readTableTheme()).toBe('felt');

    expect(readHandSortMode()).toBe('color');
    saveHandSortMode('value');
    expect(readHandSortMode()).toBe('value');
    store.set('tv-uno-sort-mode', 'invalid');
    expect(readHandSortMode()).toBe('color');

    expect(readBotSpeed()).toBe(1);
    saveBotSpeed(2);
    expect(readBotSpeed()).toBe(2);
    store.set('tv-uno-bot-speed', '9');
    expect(readBotSpeed()).toBe(1);

    expect(scaleBotDelay(800, 1)).toBe(800);
    expect(scaleBotDelay(800, 2)).toBe(400);
    expect(scaleBotDelay(100, 2)).toBe(80);

    vi.stubGlobal('window', {
      localStorage: {
        getItem: () => {
          throw new Error('SecurityError');
        },
        setItem: () => {
          throw new Error('QuotaExceededError');
        },
      },
    });
    expect(() => saveTableTheme('wood')).not.toThrow();
    expect(readTableTheme()).toBe('felt');
    expect(() => saveHandSortMode('value')).not.toThrow();
    expect(readHandSortMode()).toBe('color');
    expect(() => saveBotSpeed(2)).not.toThrow();
    expect(readBotSpeed()).toBe(1);
  });

  it('keeps the pre-bot snapshot visible until each bot card lands and replays deck counts', () => {
    const top: UnoCard = { id: 'top', color: 'red', value: '3' };
    const older: UnoCard = { id: 'older', color: 'blue', value: '2' };
    const played: UnoCard = { id: 'played', color: 'wild', value: 'wild' };
    const comboFirst: UnoCard = { id: 'combo-1', color: 'green', value: '5' };
    const comboLast: UnoCard = { id: 'combo-2', color: 'yellow', value: '5' };
    const stateBeforeBot: UnoBotReplayStart = {
      myHand: SAMPLE_HAND,
      previousTopCards: [older],
      topCard: top,
      activeColor: 'red',
      deckCount: 30,
      pendingDraw: 0,
      opponentCardCount: 4,
      opponentUnoDeclared: false,
    };
    const steps: UnoBotStep[] = [
      {
        type: 'play',
        card: played,
        cards: [played],
        chosenColor: 'green',
        text: 'bot plays',
        opponentCardCountAfter: 3,
        activeColorAfter: 'green',
        topCardAfter: played,
        deckCountAfter: 30,
        pendingDrawAfter: 0,
        opponentUnoAfter: false,
      },
      {
        type: 'play',
        card: comboLast,
        cards: [comboFirst, comboLast],
        text: 'bot combo',
        opponentCardCountAfter: 1,
        activeColorAfter: 'yellow',
        topCardAfter: comboLast,
        deckCountAfter: 30,
        pendingDrawAfter: 0,
        opponentUnoAfter: true,
      },
    ];

    expect(getBotReplayDisplayState(stateBeforeBot, steps, 0, false)).toMatchObject({
      topCard: top,
      previousTopCards: [older],
      activeColor: 'red',
      deckCount: 30,
      opponentCardCount: 4,
    });
    expect(getBotReplayDisplayState(stateBeforeBot, steps, 0, true)).toMatchObject({
      topCard: played,
      previousTopCards: [older, top],
      activeColor: 'green',
      opponentCardCount: 3,
    });
    expect(getBotReplayDisplayState(stateBeforeBot, steps, 1, false)).toMatchObject({
      topCard: played,
      previousTopCards: [older, top],
      activeColor: 'green',
      opponentCardCount: 3,
      opponentUnoDeclared: false,
    });
    expect(getBotReplayDisplayState(stateBeforeBot, steps, 1, true)).toMatchObject({
      topCard: comboLast,
      previousTopCards: [older, top, played, comboFirst],
      activeColor: 'yellow',
      opponentCardCount: 1,
      opponentUnoDeclared: true,
    });
  });

  it('pluralizes Russian card counts in nominative and accusative cases', () => {
    expect(formatCardCount(0)).toBe('0 карт');
    expect(formatCardCount(1)).toBe('1 карта');
    expect(formatCardCount(1, 'acc')).toBe('1 карту');
    expect(formatCardCount(2)).toBe('2 карты');
    expect(formatCardCount(4, 'acc')).toBe('4 карты');
    expect(formatCardCount(5, 'acc')).toBe('5 карт');
    expect(formatCardCount(11)).toBe('11 карт');
    expect(formatCardCount(12, 'acc')).toBe('12 карт');
    expect(formatCardCount(14)).toBe('14 карт');
    expect(formatCardCount(21, 'acc')).toBe('21 карту');
    expect(formatCardCount(22)).toBe('22 карты');
  });

  it('computes and cycles valid combo final colors while keeping starter playable', () => {
    const red2: UnoCard = { id: 'r2', color: 'red', value: '2' };
    const red2b: UnoCard = { id: 'r2b', color: 'red', value: '2' };
    const blue2: UnoCard = { id: 'b2', color: 'blue', value: '2' };
    const green2: UnoCard = { id: 'g2', color: 'green', value: '2' };

    const onRed7: UnoComboContext = {
      topCard: { id: 't', color: 'red', value: '7' },
      activeColor: 'red',
      pendingDraw: 0,
      pendingDrawType: null,
      rules: 'stack',
    };
    expect(getComboColorVariants([red2, blue2], onRed7)).toHaveLength(1);
    expect(cycleComboFinalColor([red2, blue2], onRed7)).toBeNull();

    expect(getComboColorVariants([red2, blue2, green2], onRed7).map((v) => v.color)).toEqual([
      'blue',
      'green',
    ]);
    expect(cycleComboFinalColor([red2, blue2, green2], onRed7)).toEqual(['r2', 'g2', 'b2']);
    expect(cycleComboFinalColor([red2, green2, blue2], onRed7)).toEqual(['r2', 'b2', 'g2']);

    expect(getComboColorVariants([red2, blue2, red2b], onRed7).map((v) => v.color)).toEqual([
      'red',
      'blue',
    ]);

    const onYellow2: UnoComboContext = {
      ...onRed7,
      topCard: { id: 't2', color: 'yellow', value: '2' },
      activeColor: 'yellow',
    };
    const pool = [red2, blue2, green2];
    const toCards = (ids: string[]) => ids.map((id) => pool.find((c) => c.id === id)!);
    const step1 = cycleComboFinalColor(pool, onYellow2)!;
    const step2 = cycleComboFinalColor(toCards(step1), onYellow2)!;
    const step3 = cycleComboFinalColor(toCards(step2), onYellow2)!;
    expect([step1.at(-1), step2.at(-1), step3.at(-1)]).toEqual(['r2', 'b2', 'g2']);
  });

  it('resolves smart first tap on a non-matching numeric card when a matching starter exists', () => {
    const red2: UnoCard = { id: 'r2', color: 'red', value: '2' };
    const blue2: UnoCard = { id: 'b2', color: 'blue', value: '2' };
    const redSkip: UnoCard = { id: 'rs', color: 'red', value: 'skip' };
    const blueSkip: UnoCard = { id: 'bs', color: 'blue', value: 'skip' };
    const ctx: UnoComboContext = {
      topCard: { id: 't', color: 'red', value: '7' },
      activeColor: 'red',
      pendingDraw: 0,
      pendingDrawType: null,
      rules: 'stack',
    };

    expect(resolveSmartComboStart(blue2, [red2, blue2], ctx)).toEqual(['r2', 'b2']);
    expect(resolveSmartComboStart(red2, [red2, blue2], ctx)).toBeNull();
    expect(resolveSmartComboStart(blue2, [blue2], ctx)).toBeNull();
    expect(resolveSmartComboStart(blueSkip, [redSkip, blueSkip], ctx)).toBeNull();
    expect(resolveSmartComboStart(blue2, [red2, blue2], { ...ctx, pendingDraw: 2 })).toBeNull();
  });
});
