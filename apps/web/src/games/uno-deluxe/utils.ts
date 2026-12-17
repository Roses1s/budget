import { sortUnoHand, type UnoBotStep, type UnoCard, type UnoColor } from '@budget/shared';
import type { CSSProperties } from 'react';
import type { FlightBox } from './UnoDeluxeFlightLayer';

export type TableTheme = 'felt' | 'neon' | 'wood';
export type HandSortMode = 'color' | 'value';

const THEME_STORAGE_KEY = 'budget:uno-deluxe:theme';
export const THEME_ORDER: readonly TableTheme[] = ['felt', 'neon', 'wood'];

export const TABLE_THEMES: Record<
  TableTheme,
  {
    label: string;
    bgStyle: CSSProperties;
    ringOpacity: number;
    hudBg: string;
  }
> = {
  felt: {
    label: 'Сукно',
    bgStyle: {
      background:
        'radial-gradient(ellipse 85% 65% at 50% 42%, #166534 0%, #0f4c2a 48%, #072617 100%)',
    },
    ringOpacity: 0.34,
    hudBg: 'bg-black/30 border-white/12',
  },
  neon: {
    label: 'Неон',
    bgStyle: {
      background:
        'radial-gradient(ellipse 80% 62% at 50% 42%, #1e1b4b 0%, #0f1024 52%, #05050a 100%)',
    },
    ringOpacity: 0.5,
    hudBg: 'bg-white/6 border-white/12',
  },
  wood: {
    label: 'Дерево',
    bgStyle: {
      background:
        'radial-gradient(ellipse 85% 65% at 50% 42%, #78350f 0%, #451a03 52%, #1c0c04 100%)',
    },
    ringOpacity: 0.32,
    hudBg: 'bg-black/35 border-amber-200/15',
  },
};

export const PREV_CARD_TRANSFORMS = [
  'translate(-11px, 3px) rotate(-13deg)',
  'translate(10px, -2px) rotate(11deg)',
  'translate(-6px, -4px) rotate(-6deg)',
  'translate(6px, 3px) rotate(6deg)',
] as const;

const VALUE_SORT_ORDER: Record<UnoCard['value'], number> = {
  '0': 0,
  '1': 1,
  '2': 2,
  '3': 3,
  '4': 4,
  '5': 5,
  '6': 6,
  '7': 7,
  '8': 8,
  '9': 9,
  skip: 10,
  reverse: 11,
  draw2: 12,
  wild: 13,
  wild4: 14,
};

export function sortHandByMode(hand: readonly UnoCard[], mode: HandSortMode): UnoCard[] {
  if (mode === 'color') return sortUnoHand(hand);
  return [...hand].sort((a, b) => {
    const diff = VALUE_SORT_ORDER[a.value] - VALUE_SORT_ORDER[b.value];
    if (diff !== 0) return diff;
    return a.color.localeCompare(b.color);
  });
}

export function readTableTheme(): TableTheme {
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'felt' || saved === 'neon' || saved === 'wood') return saved;
  } catch {
    // ignore
  }
  return 'felt';
}

export function saveTableTheme(theme: TableTheme): void {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // ignore
  }
}

export const AURA_COLORS: readonly UnoColor[] = ['red', 'blue', 'green', 'yellow'];

export interface BotReplayState {
  steps: UnoBotStep[];
  currentIndex: number;
  previousTopCard: UnoCard | null;
  handBeforeBot: UnoCard[] | null;
}

export interface OptimisticFlight {
  cardIds: string[];
  card: UnoCard;
  color: UnoColor;
  landed: boolean;
  /** Keep showing previous top card underneath until flying card reaches discard pile */
  previousTopCard: UnoCard | null;
}

export interface ActionCallout {
  label: string;
  tone: 'red' | 'blue' | 'green' | 'yellow' | 'amber';
  key: number;
}

export interface ActiveDragState {
  card: UnoCard;
  el: HTMLButtonElement;
  pointerId: number;
  startX: number;
  startY: number;
  lastY: number;
  lastTime: number;
  vy: number;
  baseTransform: string;
  baseZIndex: string;
  engaged: boolean;
  swiped: boolean;
  rafId: number | null;
  dx: number;
  dy: number;
}

export function rectToFlightBox(rect: DOMRect, rotate = 0): FlightBox {
  return {
    cx: rect.left + rect.width / 2,
    cy: rect.top + rect.height / 2,
    width: rect.width,
    height: rect.height,
    rotate,
  };
}

export function getSpecialCallout(
  card: UnoCard | undefined,
  activeColor: UnoColor,
): {
  label: string;
  tone: ActionCallout['tone'];
} | null {
  if (!card) return null;
  if (card.value === 'wild4') return { label: '+4 карты!', tone: 'red' };
  if (card.value === 'draw2') return { label: '+2 карты!', tone: activeColor };
  if (card.value === 'skip') return { label: 'Пропуск!', tone: activeColor };
  if (card.value === 'reverse') return { label: 'Разворот!', tone: activeColor };
  return null;
}

export function formatEventClock(ts: number): string {
  try {
    return new Date(ts).toLocaleTimeString('ru-RU', {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}
