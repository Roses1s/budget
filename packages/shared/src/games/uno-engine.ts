import { shuffleInPlace } from '../random.js';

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
  skip: 'Пропуск',
  reverse: 'Реверс',
  draw2: '+2',
  wild: 'Выбор цвета',
  wild4: '+4 и цвет',
};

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
  return shuffleInPlace([...items], rng);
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
    if (pendingDrawType === 'draw2') return card.value === 'draw2' || card.value === 'wild4';
    if (pendingDrawType === 'wild4') return card.value === 'wild4';
    return false;
  }

  if (card.color === 'wild') return true;
  if (card.color === activeColor) return true;
  if (card.value === topCard.value) return true;
  return false;
}

/**
 * Validates a 1-card play OR a multi-drop combo of matching number cards (0-9, any colors).
 * The first card must legally match the discard pile; all subsequent cards must share its numeric value.
 * The last card in the sequence determines the resulting active color.
 */
export function canPlayUnoCombo(
  cards: readonly UnoCard[],
  topCard: UnoCard,
  activeColor: UnoColor,
  pendingDraw: number,
  pendingDrawType: UnoPendingDrawType | null,
  rules: UnoRuleSet,
): boolean {
  if (cards.length === 0) return false;
  if (new Set(cards.map((card) => card.id)).size !== cards.length) return false;
  const first = cards[0]!;
  if (!canPlayUnoCard(first, topCard, activeColor, pendingDraw, pendingDrawType, rules)) {
    return false;
  }
  if (cards.length === 1) return true;

  // Multi-drop is allowed for numeric cards 0..9 only, and never while answering a stacked penalty
  if (pendingDraw > 0) return false;
  if (!isUnoNumberCard(first)) return false;
  for (let i = 1; i < cards.length; i++) {
    const c = cards[i]!;
    if (!isUnoNumberCard(c) || c.value !== first.value) return false;
  }
  return true;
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

export type UnoBotDecision =
  | { action: 'draw' }
  | {
      action: 'play';
      cardIds: string[];
      chosenColor?: UnoColor;
      callUno?: boolean;
    };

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

  if (difficulty === 'easy') {
    const nonWild = playable.filter((c) => c.color !== 'wild');
    const pool = nonWild.length > 0 ? nonWild : playable;
    const picked = pool[Math.floor(rng() * pool.length)]!;
    const remaining = hand.filter((c) => c.id !== picked.id);
    const shouldCallUno = remaining.length === 1 ? rng() < 0.65 : false;
    return {
      action: 'play',
      cardIds: [picked.id],
      chosenColor:
        picked.color === 'wild'
          ? rng() < 0.6
            ? pickBestColorForHand(remaining, rng)
            : UNO_COLORS[Math.floor(rng() * UNO_COLORS.length)]!
          : undefined,
      callUno: shouldCallUno,
    };
  }

  // Hard bot scoring: evaluates single cards AND matching-number multi-drop combos!
  const oppLow = opponentCardCount <= 2;

  let bestCombo: UnoCard[] = [playable[0]!];
  let bestScore = -Infinity;

  for (const card of playable) {
    // Build combo if this is a numeric card and we have other copies of the same number
    let combo: UnoCard[] = [card];
    if (pendingDraw === 0 && isUnoNumberCard(card)) {
      const siblings = hand.filter(
        (c) => c.id !== card.id && isUnoNumberCard(c) && c.value === card.value,
      );
      if (siblings.length > 0) {
        // Order siblings so the LAST card has the color most abundant in our remaining hand!
        const remAfterCombo = hand.filter(
          (c) => c.id !== card.id && !siblings.some((s) => s.id === c.id),
        );
        const remColorCounts: Record<UnoColor, number> = { red: 0, yellow: 0, green: 0, blue: 0 };
        for (const r of remAfterCombo) {
          if (r.color !== 'wild') remColorCounts[r.color] += 1;
        }
        const sortedSiblings = [...siblings].sort((a, b) => {
          const ca = a.color === 'wild' ? 0 : remColorCounts[a.color];
          const cb = b.color === 'wild' ? 0 : remColorCounts[b.color];
          return ca - cb;
        });
        combo = [card, ...sortedSiblings];
      }
    }

    const lastCard = combo[combo.length - 1]!;
    const cardsLeft = hand.length - combo.length;
    const chosenIdsForCombo = new Set(combo.map((c) => c.id));
    let score = 0;

    if (cardsLeft === 0) {
      score += 1000;
    } else if (combo.length > 1) {
      // Dumping 2-4 matching numbers in one turn is huge tempo!
      score += 38 + combo.length * 24 + Number(card.value);
    } else if (card.value === 'wild4') {
      score += oppLow ? 85 : -35;
    } else if (card.value === 'wild') {
      score += oppLow ? 25 : -25;
    } else if (card.value === 'draw2') {
      score += oppLow ? 95 : 42;
    } else if (card.value === 'skip' || card.value === 'reverse') {
      score += oppLow ? 80 : 50;
    } else {
      score += 15 + Number(card.value) * 1.2;
    }

    const remainingColorCounts: Record<UnoColor, number> = { red: 0, yellow: 0, green: 0, blue: 0 };
    for (const remainingCard of hand) {
      if (!chosenIdsForCombo.has(remainingCard.id) && remainingCard.color !== 'wild') {
        remainingColorCounts[remainingCard.color] += 1;
      }
    }

    if (lastCard.color !== 'wild') {
      score += remainingColorCounts[lastCard.color] * 5;
      if (
        lastCard.color !== activeColor &&
        remainingColorCounts[lastCard.color] > remainingColorCounts[activeColor]
      ) {
        score += 10;
      }
    }

    score += rng() * 2;
    if (score > bestScore) {
      bestScore = score;
      bestCombo = combo;
    }
  }

  const chosenIds = new Set(bestCombo.map((c) => c.id));
  const remaining = hand.filter((c) => !chosenIds.has(c.id));
  const firstBest = bestCombo[0]!;
  const shouldCallUno = remaining.length === 1 ? rng() < 0.9 : false;

  return {
    action: 'play',
    cardIds: bestCombo.map((c) => c.id),
    chosenColor: firstBest.color === 'wild' ? pickBestColorForHand(remaining, rng) : undefined,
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

export function formatUnoComboLabel(cards: readonly UnoCard[], chosenColor?: UnoColor): string {
  if (cards.length <= 1) {
    return cards[0] ? formatUnoCardLabel(cards[0], chosenColor) : '';
  }
  const first = cards[0]!;
  const last = cards[cards.length - 1]!;
  const allSameColor = cards.every((c) => c.color === first.color);
  if (allSameColor && first.color !== 'wild') {
    return `${cards.length}× «${first.value}» (${UNO_COLOR_LABELS[first.color]})`;
  }
  const lastColorLabel = last.color === 'wild' ? '' : UNO_COLOR_LABELS[last.color];
  return `${cards.length}× «${first.value}» → ${lastColorLabel}`;
}
