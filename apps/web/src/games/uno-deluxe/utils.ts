import {
  canPlayUnoCard,
  canPlayUnoCombo,
  pluralizeRu,
  isUnoNumberCard,
  sortUnoHand,
  type UnoBotReplayStart,
  type UnoBotStep,
  type UnoCard,
  type UnoColor,
  type UnoPendingDrawType,
  type UnoRuleSet,
} from '@budget/shared';
import type { CSSProperties } from 'react';
import type { FlightBox } from './UnoDeluxeFlightLayer';

export type TableTheme = 'felt' | 'neon' | 'wood' | 'amoled';
export type HandSortMode = 'color' | 'value';
export type BotSpeed = 1 | 2;

const THEME_STORAGE_KEY = 'tv-uno-theme';
const SORT_MODE_STORAGE_KEY = 'tv-uno-sort-mode';
const BOT_SPEED_STORAGE_KEY = 'tv-uno-bot-speed';
const LEGACY_THEME_STORAGE_KEY = 'budget:uno-deluxe:theme';
const LEGACY_SORT_MODE_STORAGE_KEY = 'budget:uno-deluxe:sort-mode';
const LEGACY_BOT_SPEED_STORAGE_KEY = 'budget:uno-deluxe:bot-speed';

function readMigratedStorageValue(key: string, legacyKey: string): string | null {
  try {
    const currentValue = window.localStorage.getItem(key);
    if (currentValue !== null) {
      try {
        window.localStorage.removeItem(legacyKey);
      } catch {
        // Keep the new value authoritative if legacy-key cleanup is unavailable.
      }
      return currentValue;
    }

    const legacyValue = window.localStorage.getItem(legacyKey);
    if (legacyValue === null) return null;
    try {
      window.localStorage.setItem(key, legacyValue);
      window.localStorage.removeItem(legacyKey);
    } catch {
      // Return the legacy value even when migration cannot persist it; do not lose the setting.
    }
    return legacyValue;
  } catch {
    return null;
  }
}

export const THEME_ORDER: readonly TableTheme[] = ['felt', 'neon', 'wood', 'amoled'];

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
  amoled: {
    label: 'Ночь',
    bgStyle: {
      background: '#000000',
    },
    ringOpacity: 0.42,
    hudBg: 'bg-zinc-900/75 border-white/12',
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
    const colorDiff = a.color.localeCompare(b.color);
    return colorDiff !== 0 ? colorDiff : a.id.localeCompare(b.id);
  });
}

export function readTableTheme(): TableTheme {
  try {
    const saved = readMigratedStorageValue(THEME_STORAGE_KEY, LEGACY_THEME_STORAGE_KEY);
    if (saved === 'felt' || saved === 'neon' || saved === 'wood' || saved === 'amoled') {
      return saved;
    }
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

export function readHandSortMode(): HandSortMode {
  try {
    const saved = readMigratedStorageValue(SORT_MODE_STORAGE_KEY, LEGACY_SORT_MODE_STORAGE_KEY);
    if (saved === 'color' || saved === 'value') return saved;
  } catch {
    // ignore
  }
  return 'color';
}

export function saveHandSortMode(mode: HandSortMode): void {
  try {
    window.localStorage.setItem(SORT_MODE_STORAGE_KEY, mode);
  } catch {
    // ignore
  }
}

export function readBotSpeed(): BotSpeed {
  try {
    const saved = readMigratedStorageValue(BOT_SPEED_STORAGE_KEY, LEGACY_BOT_SPEED_STORAGE_KEY);
    if (saved === '2') return 2;
  } catch {
    // ignore
  }
  return 1;
}

export function saveBotSpeed(speed: BotSpeed): void {
  try {
    window.localStorage.setItem(BOT_SPEED_STORAGE_KEY, String(speed));
  } catch {
    // ignore
  }
}

export function scaleBotDelay(ms: number, speed: BotSpeed): number {
  return speed === 2 ? Math.max(80, Math.round(ms / 2)) : ms;
}

export function formatCardCount(count: number, grammaticalCase: 'nom' | 'acc' = 'nom'): string {
  const singular = grammaticalCase === 'acc' ? 'карту' : 'карта';
  return `${count} ${pluralizeRu(count, singular, 'карты', 'карт')}`;
}

export interface UnoComboContext {
  topCard: UnoCard;
  activeColor: UnoColor;
  pendingDraw: number;
  pendingDrawType: UnoPendingDrawType | null;
  rules: UnoRuleSet;
}

export const AURA_COLORS: readonly UnoColor[] = ['red', 'blue', 'green', 'yellow'];

/**
 * Returns distinct valid final colors achievable by reordering `selectedCards`
 * (keeping the first card legally playable on the table), sorted in stable `AURA_COLORS` order.
 */
export function getComboColorVariants(
  selectedCards: readonly UnoCard[],
  ctx: UnoComboContext,
): Array<{ color: UnoColor; cardIds: string[] }> {
  if (selectedCards.length < 2) return [];
  const byColor = new Map<UnoColor, string[]>();
  for (let lastIdx = 0; lastIdx < selectedCards.length; lastIdx++) {
    const lastCard = selectedCards[lastIdx]!;
    if (lastCard.color === 'wild' || byColor.has(lastCard.color)) continue;
    const others = selectedCards.filter((_, i) => i !== lastIdx);
    const validFirstIdx = others.findIndex((c) =>
      canPlayUnoCard(
        c,
        ctx.topCard,
        ctx.activeColor,
        ctx.pendingDraw,
        ctx.pendingDrawType,
        ctx.rules,
      ),
    );
    if (validFirstIdx === -1) continue;
    const reordered = [
      others[validFirstIdx]!,
      ...others.filter((_, i) => i !== validFirstIdx),
      lastCard,
    ];
    if (
      canPlayUnoCombo(
        reordered,
        ctx.topCard,
        ctx.activeColor,
        ctx.pendingDraw,
        ctx.pendingDrawType,
        ctx.rules,
      )
    ) {
      byColor.set(
        lastCard.color,
        reordered.map((c) => c.id),
      );
    }
  }
  return Array.from(byColor.entries())
    .map(([color, cardIds]) => ({ color, cardIds }))
    .sort((a, b) => AURA_COLORS.indexOf(a.color) - AURA_COLORS.indexOf(b.color));
}

export function cycleComboFinalColor(
  selectedCards: readonly UnoCard[],
  ctx: UnoComboContext,
): string[] | null {
  const variants = getComboColorVariants(selectedCards, ctx);
  if (variants.length < 2) return null;
  const currentLast = selectedCards[selectedCards.length - 1]!;
  const currentIdx = variants.findIndex((v) => v.color === currentLast.color);
  const next = variants[(currentIdx + 1) % variants.length]!;
  return next.cardIds;
}

/**
 * When tapping a non-playable numeric card (e.g. blue 2 on red 7), returns `[starterId, tapped.id]`
 * if the hand holds a matching-value card that can legally start the combo (e.g. red 2).
 */
export function resolveSmartComboStart(
  tapped: UnoCard,
  hand: readonly UnoCard[],
  ctx: UnoComboContext,
): string[] | null {
  if (ctx.pendingDraw > 0 || !isUnoNumberCard(tapped)) return null;
  if (
    canPlayUnoCard(
      tapped,
      ctx.topCard,
      ctx.activeColor,
      ctx.pendingDraw,
      ctx.pendingDrawType,
      ctx.rules,
    )
  ) {
    return null;
  }
  const starter = hand.find(
    (c) =>
      c.id !== tapped.id &&
      isUnoNumberCard(c) &&
      c.value === tapped.value &&
      canPlayUnoCombo(
        [c, tapped],
        ctx.topCard,
        ctx.activeColor,
        ctx.pendingDraw,
        ctx.pendingDrawType,
        ctx.rules,
      ),
  );
  return starter ? [starter.id, tapped.id] : null;
}

export interface BotReplayState {
  steps: UnoBotStep[];
  currentIndex: number;
  stateBeforeBot: UnoBotReplayStart;
}

export function getBotReplayDisplayState(
  stateBeforeBot: UnoBotReplayStart,
  steps: readonly UnoBotStep[],
  currentIndex: number,
  currentStepLanded: boolean,
): UnoBotReplayStart {
  const previousSteps = steps.slice(0, Math.max(0, currentIndex));
  const currentStep = steps[currentIndex];
  let discardHistory = [...stateBeforeBot.previousTopCards, stateBeforeBot.topCard];
  let previousStep: UnoBotStep | undefined;

  for (const step of previousSteps) {
    previousStep = step;
    if (step.type === 'play') {
      discardHistory.push(
        ...(step.cards?.length ? step.cards : step.card ? [step.card] : [step.topCardAfter]),
      );
    }
  }

  const playIsInFlight = currentStep?.type === 'play' && !currentStepLanded;
  if (currentStep && !playIsInFlight && currentStep.type === 'play') {
    discardHistory.push(
      ...(currentStep.cards?.length
        ? currentStep.cards
        : currentStep.card
          ? [currentStep.card]
          : [currentStep.topCardAfter]),
    );
  }
  discardHistory = discardHistory.slice(-5);

  const topCard = playIsInFlight
    ? (discardHistory[discardHistory.length - 1] ?? stateBeforeBot.topCard)
    : (currentStep?.topCardAfter ??
      discardHistory[discardHistory.length - 1] ??
      stateBeforeBot.topCard);
  const previousTopCards = discardHistory.slice(0, -1).slice(-4);

  return {
    ...stateBeforeBot,
    previousTopCards,
    topCard,
    activeColor: playIsInFlight
      ? (previousStep?.activeColorAfter ?? stateBeforeBot.activeColor)
      : (currentStep?.activeColorAfter ?? stateBeforeBot.activeColor),
    deckCount: playIsInFlight
      ? (previousStep?.deckCountAfter ?? stateBeforeBot.deckCount)
      : (currentStep?.deckCountAfter ?? stateBeforeBot.deckCount),
    pendingDraw: playIsInFlight
      ? (previousStep?.pendingDrawAfter ?? stateBeforeBot.pendingDraw)
      : (currentStep?.pendingDrawAfter ?? stateBeforeBot.pendingDraw),
    opponentCardCount: playIsInFlight
      ? (previousStep?.opponentCardCountAfter ?? stateBeforeBot.opponentCardCount)
      : (currentStep?.opponentCardCountAfter ?? stateBeforeBot.opponentCardCount),
    opponentUnoDeclared: playIsInFlight
      ? (previousStep?.opponentUnoAfter ?? stateBeforeBot.opponentUnoDeclared)
      : (currentStep?.opponentUnoAfter ?? stateBeforeBot.opponentUnoDeclared),
  };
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
  dragLayer: HTMLDivElement;
  pointerId: number;
  startX: number;
  startY: number;
  lastY: number;
  lastTime: number;
  vy: number;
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
