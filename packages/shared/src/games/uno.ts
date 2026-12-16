import { z } from 'zod';

export const UNO_COLORS = ['red', 'yellow', 'green', 'blue'] as const;
export type UnoColor = (typeof UNO_COLORS)[number];
export type UnoCardColor = UnoColor | 'wild';

export const UNO_NUMBER_VALUES = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;
export const UNO_ACTION_VALUES = ['skip', 'reverse', 'draw2'] as const;
export const UNO_WILD_VALUES = ['wild', 'wild4'] as const;
export const UNO_CARD_VALUES = [
  ...UNO_NUMBER_VALUES,
  ...UNO_ACTION_VALUES,
  ...UNO_WILD_VALUES,
] as const;
export type UnoCardValue = (typeof UNO_CARD_VALUES)[number];

export interface UnoCard {
  id: string;
  color: UnoCardColor;
  value: UnoCardValue;
}

export const UNO_MODES = ['pvp', 'bot_easy', 'bot_hard'] as const;
export type UnoMode = (typeof UNO_MODES)[number];

export const UNO_RULE_SETS = ['classic', 'stack'] as const;
export type UnoRuleSet = (typeof UNO_RULE_SETS)[number];

export type UnoMatchStatus = 'playing' | 'finished' | 'abandoned';
export type UnoPendingDrawType = 'draw2' | 'wild4';

export const UNO_QUICK_PHRASES = [
  'Вот это комбо!',
  'За что +4?!',
  'УНО близко!',
  'Хорошая игра!',
] as const;
export type UnoQuickPhrase = (typeof UNO_QUICK_PHRASES)[number];

export const UNO_WAGER_PRESETS = [
  'Кофе в постель',
  'Массаж 20 минут',
  'Выбор фильма на вечер',
  'Ужин без готовки',
  'Десерт на выбор',
] as const;

export const UNO_COLOR_LABELS: Record<UnoColor, string> = {
  red: 'красный',
  yellow: 'жёлтый',
  green: 'зелёный',
  blue: 'синий',
};

export const UNO_VALUE_LABELS: Record<UnoCardValue, string> = {
  '0': '0',
  '1': '1',
  '2': '2',
  '3': '3',
  '4': '4',
  '5': '5',
  '6': '6',
  '7': '7',
  '8': '8',
  '9': '9',
  skip: 'Пропуск ⊘',
  reverse: 'Реверс ⇄',
  draw2: '+2',
  wild: 'Выбор цвета',
  wild4: '+4 и цвет',
};

export const createUnoMatchSchema = z.object({
  mode: z.enum(UNO_MODES),
  rules: z.enum(UNO_RULE_SETS).default('classic'),
  wager: z
    .string()
    .trim()
    .max(80, 'Желание не длиннее 80 символов')
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined)),
});

export const playUnoCardSchema = z.object({
  cardId: z.string().min(1).max(32),
  chosenColor: z.enum(UNO_COLORS).optional(),
  callUno: z.boolean().optional(),
});

export const unoCallSchema = z.object({
  action: z.enum(['declare', 'catch']),
});

export const unoReactionSchema = z.object({
  text: z.enum(UNO_QUICK_PHRASES),
});

export interface UnoReaction {
  by: 'me' | 'opponent';
  text: string;
  at: number;
}

export interface UnoEventEntry {
  by: 'me' | 'opponent';
  type: 'play' | 'draw' | 'pass' | 'uno' | 'catch' | 'penalty';
  card?: UnoCard;
  chosenColor?: UnoColor;
  count?: number;
  text: string;
  at: number;
}

export interface UnoBotStep {
  type: 'play' | 'draw' | 'pass' | 'uno' | 'catch' | 'penalty';
  card?: UnoCard;
  chosenColor?: UnoColor;
  count?: number;
  text: string;
  opponentCardCountAfter: number;
  activeColorAfter: UnoColor;
  topCardAfter: UnoCard;
  pendingDrawAfter: number;
  opponentUnoAfter: boolean;
}

export interface UnoPlayerSummaryStats {
  cardsPlayed: number;
  cardsDrawn: number;
  actionsPlayed: number;
  unoCatches: number;
  cardsLeft: number;
}

export interface UnoMatchSummaryStats {
  me: UnoPlayerSummaryStats;
  opponent: UnoPlayerSummaryStats;
  maxStack: number;
}

export interface UnoMatchSummaryDto {
  id: string;
  mode: UnoMode;
  rules: UnoRuleSet;
  status: UnoMatchStatus;
  opponentName: string;
  isMyTurn: boolean;
  myCardCount: number;
  opponentCardCount: number;
  didIWin: boolean | null;
  moveCount: number;
  wager: string | null;
  wagerClaimed: boolean;
  updatedAt: number;
  finishedAt: number | null;
}

export interface UnoMatchStateDto {
  id: string;
  mode: UnoMode;
  rules: UnoRuleSet;
  status: UnoMatchStatus;
  opponentName: string;
  isMyTurn: boolean;
  didIWin: boolean | null;
  moveCount: number;
  topCard: UnoCard;
  activeColor: UnoColor;
  deckCount: number;
  pendingDraw: number;
  pendingDrawType: UnoPendingDrawType | null;
  myHand: UnoCard[];
  playableCardIds: string[];
  drawnCardId: string | null;
  opponentCardCount: number;
  myUnoDeclared: boolean;
  opponentUnoDeclared: boolean;
  canDeclareUno: boolean;
  canCatchOpponentUno: boolean;
  recentEvents: UnoEventEntry[];
  lastReaction: UnoReaction | null;
  rematchMatchId: string | null;
  wager: string | null;
  wagerClaimed: boolean;
  wagerCouponId: string | null;
  matchSummary: UnoMatchSummaryStats | null;
  createdAt: number;
  updatedAt: number;
  finishedAt: number | null;
}

export interface UnoListResponse {
  activeMatches: UnoMatchSummaryDto[];
  recentMatches: UnoMatchSummaryDto[];
  pendingTurnsCount: number;
  stats: {
    pvpWins: number;
    pvpLosses: number;
    botWins: number;
    botLosses: number;
    currentWinStreak: number;
  };
}

/** Standard 108-card UNO deck with deterministic unique card IDs */
export function createUnoDeck(): UnoCard[] {
  const deck: UnoCard[] = [];
  for (const color of UNO_COLORS) {
    const prefix = color[0]!;
    deck.push({ id: `${prefix}_0`, color, value: '0' });
    for (const num of ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as const) {
      deck.push({ id: `${prefix}_${num}_a`, color, value: num });
      deck.push({ id: `${prefix}_${num}_b`, color, value: num });
    }
    for (const action of UNO_ACTION_VALUES) {
      deck.push({ id: `${prefix}_${action}_a`, color, value: action });
      deck.push({ id: `${prefix}_${action}_b`, color, value: action });
    }
  }
  for (let i = 1; i <= 4; i++) {
    deck.push({ id: `w_${i}`, color: 'wild', value: 'wild' });
    deck.push({ id: `w4_${i}`, color: 'wild', value: 'wild4' });
  }
  return deck;
}

export function shuffleUnoCards<T>(items: readonly T[], rng: () => number = Math.random): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i]!;
    copy[i] = copy[j]!;
    copy[j] = tmp;
  }
  return copy;
}

const COLOR_SORT_ORDER: Record<UnoCardColor, number> = {
  red: 0,
  yellow: 1,
  green: 2,
  blue: 3,
  wild: 4,
};

const VALUE_SORT_ORDER: Record<UnoCardValue, number> = {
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

export function sortUnoHand(hand: readonly UnoCard[]): UnoCard[] {
  return [...hand].sort((a, b) => {
    const cDiff = COLOR_SORT_ORDER[a.color] - COLOR_SORT_ORDER[b.color];
    if (cDiff !== 0) return cDiff;
    const vDiff = VALUE_SORT_ORDER[a.value] - VALUE_SORT_ORDER[b.value];
    if (vDiff !== 0) return vDiff;
    return a.id.localeCompare(b.id);
  });
}

export function isUnoNumberCard(card: UnoCard): boolean {
  return card.color !== 'wild' && (UNO_NUMBER_VALUES as readonly string[]).includes(card.value);
}

export function isUnoActionCard(card: UnoCard): boolean {
  return (
    card.value === 'skip' ||
    card.value === 'reverse' ||
    card.value === 'draw2' ||
    card.value === 'wild' ||
    card.value === 'wild4'
  );
}

/**
 * Checks whether `card` can legally be played on `topCard` given the current activeColor
 * and any pending stacked draw penalty.
 */
export function canPlayUnoCard(
  card: UnoCard,
  topCard: UnoCard,
  activeColor: UnoColor,
  pendingDraw: number,
  pendingDrawType: UnoPendingDrawType | null,
  rules: UnoRuleSet,
): boolean {
  if (pendingDraw > 0) {
    if (rules !== 'stack') return false;
    if (pendingDrawType === 'draw2') return card.value === 'draw2';
    if (pendingDrawType === 'wild4') return card.value === 'wild4';
    return false;
  }

  if (card.color === 'wild') return true;
  if (card.color === activeColor) return true;
  if (card.value === topCard.value) return true;
  return false;
}

export function getPlayableUnoCardIds(
  hand: readonly UnoCard[],
  topCard: UnoCard,
  activeColor: UnoColor,
  pendingDraw: number,
  pendingDrawType: UnoPendingDrawType | null,
  rules: UnoRuleSet,
  drawnCardId: string | null = null,
): string[] {
  if (drawnCardId) {
    const drawn = hand.find((c) => c.id === drawnCardId);
    if (drawn && canPlayUnoCard(drawn, topCard, activeColor, pendingDraw, pendingDrawType, rules)) {
      return [drawn.id];
    }
    return [];
  }
  return hand
    .filter((c) => canPlayUnoCard(c, topCard, activeColor, pendingDraw, pendingDrawType, rules))
    .map((c) => c.id);
}

/**
 * Draws up to `count` cards from `deck`, reshuffling `discardPile` (except the top card)
 * automatically if `deck` runs out. Never throws even if all 108 cards are in players' hands.
 */
export function drawFromUnoDeck(
  deck: readonly UnoCard[],
  discardPile: readonly UnoCard[],
  count: number,
  rng: () => number = Math.random,
): { drawn: UnoCard[]; deck: UnoCard[]; discardPile: UnoCard[]; reshuffled: boolean } {
  let nextDeck = [...deck];
  let nextDiscard = [...discardPile];
  const drawn: UnoCard[] = [];
  let reshuffled = false;

  for (let i = 0; i < count; i++) {
    if (nextDeck.length === 0) {
      if (nextDiscard.length <= 1) break;
      const top = nextDiscard[nextDiscard.length - 1]!;
      const recycled = nextDiscard.slice(0, -1);
      nextDeck = shuffleUnoCards(recycled, rng);
      nextDiscard = [top];
      reshuffled = true;
    }
    const card = nextDeck.pop();
    if (!card) break;
    drawn.push(card);
  }

  return { drawn, deck: nextDeck, discardPile: nextDiscard, reshuffled };
}

export function dealInitialUnoHands(rng: () => number = Math.random): {
  p1Hand: UnoCard[];
  p2Hand: UnoCard[];
  deck: UnoCard[];
  discardPile: UnoCard[];
  activeColor: UnoColor;
} {
  const shuffled = shuffleUnoCards(createUnoDeck(), rng);
  const p1Hand = sortUnoHand(shuffled.splice(0, 7));
  const p2Hand = sortUnoHand(shuffled.splice(0, 7));

  // Fair official start: first discard card is always a regular colored number 0..9
  const numIdx = shuffled.findIndex((c) => isUnoNumberCard(c));
  const starter =
    numIdx >= 0
      ? shuffled.splice(numIdx, 1)[0]!
      : (shuffled.pop() ?? { id: 'r_0', color: 'red', value: '0' });
  const activeColor: UnoColor = starter.color === 'wild' ? 'red' : starter.color;

  return {
    p1Hand,
    p2Hand,
    deck: shuffled,
    discardPile: [starter],
    activeColor,
  };
}

export function pickBestColorForHand(
  hand: readonly UnoCard[],
  rng: () => number = Math.random,
): UnoColor {
  const counts: Record<UnoColor, number> = { red: 0, yellow: 0, green: 0, blue: 0 };
  for (const card of hand) {
    if (card.color !== 'wild') {
      counts[card.color] +=
        card.value === 'draw2' || card.value === 'skip' || card.value === 'reverse' ? 1.4 : 1;
    }
  }
  let bestScore = -1;
  let bestColors: UnoColor[] = [];
  for (const color of UNO_COLORS) {
    if (counts[color] > bestScore) {
      bestScore = counts[color];
      bestColors = [color];
    } else if (counts[color] === bestScore) {
      bestColors.push(color);
    }
  }
  return bestColors[Math.floor(rng() * bestColors.length)] ?? 'red';
}

export interface UnoBotDecision {
  action: 'play' | 'draw';
  cardId?: string;
  chosenColor?: UnoColor;
  callUno?: boolean;
}

/**
 * Bot AI for 1v1 UNO (`bot_easy` and `bot_hard`).
 * Pure function so it is deterministic under an injected RNG and easily unit-tested.
 */
export function chooseUnoBotDecision(params: {
  hand: readonly UnoCard[];
  topCard: UnoCard;
  activeColor: UnoColor;
  pendingDraw: number;
  pendingDrawType: UnoPendingDrawType | null;
  rules: UnoRuleSet;
  difficulty: 'easy' | 'hard';
  opponentCardCount: number;
  rng?: () => number;
}): UnoBotDecision {
  const {
    hand,
    topCard,
    activeColor,
    pendingDraw,
    pendingDrawType,
    rules,
    difficulty,
    opponentCardCount,
    rng = Math.random,
  } = params;

  const playable = hand.filter((c) =>
    canPlayUnoCard(c, topCard, activeColor, pendingDraw, pendingDrawType, rules),
  );
  if (playable.length === 0) {
    return { action: 'draw' };
  }

  const shouldCallUno =
    hand.length === 2 ? (difficulty === 'hard' ? rng() < 0.9 : rng() < 0.65) : false;

  if (difficulty === 'easy') {
    const nonWild = playable.filter((c) => c.color !== 'wild');
    const pool = nonWild.length > 0 ? nonWild : playable;
    const picked = pool[Math.floor(rng() * pool.length)]!;
    const remaining = hand.filter((c) => c.id !== picked.id);
    return {
      action: 'play',
      cardId: picked.id,
      chosenColor:
        picked.color === 'wild'
          ? rng() < 0.6
            ? pickBestColorForHand(remaining, rng)
            : UNO_COLORS[Math.floor(rng() * UNO_COLORS.length)]!
          : undefined,
      callUno: shouldCallUno,
    };
  }

  // Hard bot scoring: aggressive when opponent is close to winning, preserves Wild cards otherwise
  const colorCounts: Record<UnoColor, number> = { red: 0, yellow: 0, green: 0, blue: 0 };
  for (const c of hand) {
    if (c.color !== 'wild') colorCounts[c.color] += 1;
  }

  const oppLow = opponentCardCount <= 2;
  const lastPlayWin = hand.length === 1;

  let bestCard = playable[0]!;
  let bestScore = -Infinity;

  for (const card of playable) {
    let score = 0;
    if (lastPlayWin) {
      score += 1000;
    } else if (card.value === 'wild4') {
      score += oppLow ? 85 : -35;
    } else if (card.value === 'wild') {
      score += oppLow ? 25 : -25;
    } else if (card.value === 'draw2') {
      score += oppLow ? 95 : 42;
    } else if (card.value === 'skip' || card.value === 'reverse') {
      // In 2-player UNO, skip & reverse grant an extra turn!
      score += oppLow ? 80 : 50;
    } else {
      // Prefer higher numbers (reduce risk) & colors we hold more of
      score += 15 + Number(card.value) * 1.2;
    }

    if (card.color !== 'wild') {
      score += colorCounts[card.color] * 5;
      // Switching to a color we have lots of via value match is strong
      if (card.color !== activeColor && colorCounts[card.color] > colorCounts[activeColor]) {
        score += 10;
      }
    }

    // Small jitter for variety among equally strong cards
    score += rng() * 2;
    if (score > bestScore) {
      bestScore = score;
      bestCard = card;
    }
  }

  const remaining = hand.filter((c) => c.id !== bestCard.id);
  return {
    action: 'play',
    cardId: bestCard.id,
    chosenColor: bestCard.color === 'wild' ? pickBestColorForHand(remaining, rng) : undefined,
    callUno: shouldCallUno,
  };
}

export function formatUnoCardLabel(card: UnoCard, chosenColor?: UnoColor): string {
  const val = UNO_VALUE_LABELS[card.value];
  if (card.color === 'wild') {
    return chosenColor ? `${val} → ${UNO_COLOR_LABELS[chosenColor]}` : val;
  }
  return `${val} (${UNO_COLOR_LABELS[card.color]})`;
}
