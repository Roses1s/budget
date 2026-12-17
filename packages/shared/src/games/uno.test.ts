import { describe, expect, it } from 'vitest';
import {
  canPlayUnoCard,
  canPlayUnoCombo,
  chooseUnoBotDecision,
  createUnoDeck,
  dealInitialUnoHands,
  drawFromUnoDeck,
  formatUnoComboLabel,
  getPlayableUnoCardIds,
  isUnoNumberCard,
  playUnoCardSchema,
  sortUnoHand,
  type UnoCard,
} from './uno.js';

describe('UNO engine (@budget/shared)', () => {
  it('builds exact standard 108-card deck with unique IDs', () => {
    const deck = createUnoDeck();
    expect(deck).toHaveLength(108);
    expect(new Set(deck.map((c) => c.id)).size).toBe(108);

    const wilds = deck.filter((c) => c.value === 'wild');
    const wild4s = deck.filter((c) => c.value === 'wild4');
    const zeros = deck.filter((c) => c.value === '0');
    const draw2s = deck.filter((c) => c.value === 'draw2');
    expect(wilds).toHaveLength(4);
    expect(wild4s).toHaveLength(4);
    expect(zeros).toHaveLength(4);
    expect(draw2s).toHaveLength(8);
  });

  it('deals 7 cards each and guarantees a colored numeric starter card', () => {
    for (let trial = 0; trial < 20; trial++) {
      const dealt = dealInitialUnoHands();
      expect(dealt.p1Hand).toHaveLength(7);
      expect(dealt.p2Hand).toHaveLength(7);
      expect(dealt.discardPile).toHaveLength(1);
      expect(dealt.deck).toHaveLength(108 - 15);
      expect(isUnoNumberCard(dealt.discardPile[0]!)).toBe(true);
      expect(dealt.activeColor).toBe(dealt.discardPile[0]!.color);
    }
  });

  it('enforces color/value matching and stack rules for +2 / +4', () => {
    const topRed5: UnoCard = { id: 'r_5_a', color: 'red', value: '5' };
    const blue5: UnoCard = { id: 'b_5_a', color: 'blue', value: '5' };
    const blue9: UnoCard = { id: 'b_9_a', color: 'blue', value: '9' };
    const wild4: UnoCard = { id: 'w4_1', color: 'wild', value: 'wild4' };
    const greenDraw2: UnoCard = { id: 'g_draw2_a', color: 'green', value: 'draw2' };
    const redDraw2: UnoCard = { id: 'r_draw2_a', color: 'red', value: 'draw2' };

    expect(canPlayUnoCard(blue5, topRed5, 'red', 0, null, 'classic')).toBe(true);
    expect(canPlayUnoCard(blue9, topRed5, 'red', 0, null, 'classic')).toBe(false);
    expect(canPlayUnoCard(wild4, topRed5, 'red', 0, null, 'classic')).toBe(true);

    // Stacking +2 or +4 on +2 works in stack mode (and never in classic mode)
    expect(canPlayUnoCard(greenDraw2, redDraw2, 'red', 2, 'draw2', 'stack')).toBe(true);
    expect(canPlayUnoCard(wild4, redDraw2, 'red', 2, 'draw2', 'stack')).toBe(true);
    expect(canPlayUnoCard(wild4, redDraw2, 'red', 2, 'draw2', 'classic')).toBe(false);
    expect(canPlayUnoCard(blue5, redDraw2, 'red', 2, 'draw2', 'stack')).toBe(false);

    // Stacking +4 on +4 works in stack mode, +2 cannot stack on +4
    const wild4b: UnoCard = { id: 'w4_2', color: 'wild', value: 'wild4' };
    expect(canPlayUnoCard(wild4b, wild4, 'blue', 4, 'wild4', 'stack')).toBe(true);
    expect(canPlayUnoCard(greenDraw2, wild4, 'blue', 4, 'wild4', 'stack')).toBe(false);

    // Bots prefer saving +4 when they also hold +2, and escalate to +4 when they only have +4
    for (const difficulty of ['easy', 'hard'] as const) {
      const saveWild4 = chooseUnoBotDecision({
        hand: [blue9, wild4, greenDraw2],
        topCard: redDraw2,
        activeColor: 'red',
        pendingDraw: 2,
        pendingDrawType: 'draw2',
        rules: 'stack',
        difficulty,
        opponentCardCount: 1,
        rng: () => 0.1,
      });
      expect(saveWild4.action).toBe('play');
      expect(saveWild4.cardId).toBe(greenDraw2.id);

      const escalateWild4 = chooseUnoBotDecision({
        hand: [blue9, { id: 'b_7_a', color: 'blue', value: '7' }, wild4],
        topCard: redDraw2,
        activeColor: 'red',
        pendingDraw: 2,
        pendingDrawType: 'draw2',
        rules: 'stack',
        difficulty,
        opponentCardCount: 4,
        rng: () => 0.1,
      });
      expect(escalateWild4.action).toBe('play');
      expect(escalateWild4.cardId).toBe(wild4.id);
      expect(escalateWild4.chosenColor).toBe('blue');
    }
  });

  it('restricts playable cards to the just-drawn card when drawnCardId is active', () => {
    const hand: UnoCard[] = [
      { id: 'r_3_a', color: 'red', value: '3' },
      { id: 'b_5_a', color: 'blue', value: '5' },
    ];
    const top: UnoCard = { id: 'r_5_a', color: 'red', value: '5' };

    expect(getPlayableUnoCardIds(hand, top, 'red', 0, null, 'classic', null)).toEqual([
      'r_3_a',
      'b_5_a',
    ]);
    expect(getPlayableUnoCardIds(hand, top, 'red', 0, null, 'classic', 'b_5_a')).toEqual(['b_5_a']);
  });

  it('reshuffles discard pile automatically when deck is exhausted and handles empty piles safely', () => {
    const deck: UnoCard[] = [{ id: 'r_1_a', color: 'red', value: '1' }];
    const discard: UnoCard[] = [
      { id: 'g_2_a', color: 'green', value: '2' },
      { id: 'b_3_a', color: 'blue', value: '3' },
      { id: 'y_4_a', color: 'yellow', value: '4' },
    ];

    const res = drawFromUnoDeck(deck, discard, 3);
    expect(res.drawn).toHaveLength(3);
    expect(res.reshuffled).toBe(true);
    expect(res.discardPile).toEqual([{ id: 'y_4_a', color: 'yellow', value: '4' }]);
    expect(res.deck).toHaveLength(0);

    // Exhausted deck AND single-card discard does not crash
    const emptyRes = drawFromUnoDeck([], [{ id: 'y_4_a', color: 'yellow', value: '4' }], 2);
    expect(emptyRes.drawn).toHaveLength(0);
    expect(emptyRes.discardPile).toHaveLength(1);
  });

  it('sorts hand cleanly by color and value and hard bot prefers aggressive play when opponent has 1 card', () => {
    const unsorted: UnoCard[] = [
      { id: 'w_1', color: 'wild', value: 'wild' },
      { id: 'b_9_a', color: 'blue', value: '9' },
      { id: 'r_2_a', color: 'red', value: '2' },
      { id: 'r_draw2_a', color: 'red', value: 'draw2' },
    ];
    expect(sortUnoHand(unsorted).map((c) => c.id)).toEqual(['r_2_a', 'r_draw2_a', 'b_9_a', 'w_1']);

    const decision = chooseUnoBotDecision({
      hand: [
        { id: 'r_2_a', color: 'red', value: '2' },
        { id: 'r_draw2_a', color: 'red', value: 'draw2' },
        { id: 'b_9_a', color: 'blue', value: '9' },
      ],
      topCard: { id: 'r_5_a', color: 'red', value: '5' },
      activeColor: 'red',
      pendingDraw: 0,
      pendingDrawType: null,
      rules: 'classic',
      difficulty: 'hard',
      opponentCardCount: 1,
      rng: () => 0.1,
    });
    expect(decision.action).toBe('play');
    expect(decision.cardId).toBe('r_draw2_a');
  });

  it('validates matching-number multi-drop combos (any colors) and rejects action combos', () => {
    const topRed7: UnoCard = { id: 'r_7_a', color: 'red', value: '7' };
    const red1a: UnoCard = { id: 'r_1_a', color: 'red', value: '1' };
    const red1b: UnoCard = { id: 'r_1_b', color: 'red', value: '1' };
    const blue1: UnoCard = { id: 'b_1_a', color: 'blue', value: '1' };
    const green2: UnoCard = { id: 'g_2_a', color: 'green', value: '2' };
    const redSkip: UnoCard = { id: 'r_skip_a', color: 'red', value: 'skip' };
    const blueSkip: UnoCard = { id: 'b_skip_a', color: 'blue', value: 'skip' };

    // Valid: 2 red 1s + blue 1 on red 7 (first card matches red!)
    expect(canPlayUnoCombo([red1a, red1b, blue1], topRed7, 'red', 0, null, 'classic')).toBe(true);
    expect(formatUnoComboLabel([red1a, red1b])).toBe('2× «1» (красный)');
    expect(formatUnoComboLabel([red1a, blue1])).toBe('2× «1» → синий');

    // Invalid: first card does not match active color or value
    expect(canPlayUnoCombo([blue1, red1a], topRed7, 'red', 0, null, 'classic')).toBe(false);
    // Invalid: mixed numbers
    expect(canPlayUnoCombo([red1a, green2], topRed7, 'red', 0, null, 'classic')).toBe(false);
    // Invalid: action cards cannot multi-drop
    expect(canPlayUnoCombo([redSkip, blueSkip], topRed7, 'red', 0, null, 'classic')).toBe(false);

    // Schema normalizes cardId & cardIds and rejects duplicate card IDs
    expect(playUnoCardSchema.parse({ cardId: 'r_1_a' }).cardIds).toEqual(['r_1_a']);
    expect(playUnoCardSchema.parse({ cardIds: ['r_1_a', 'b_1_a'] }).cardIds).toEqual([
      'r_1_a',
      'b_1_a',
    ]);
    expect(playUnoCardSchema.safeParse({ cardIds: ['r_1_a', 'r_1_a'] }).success).toBe(false);

    // Hard bot drops matching number combo all at once!
    const botCombo = chooseUnoBotDecision({
      hand: [red1a, red1b, blue1, { id: 'b_9_a', color: 'blue', value: '9' }],
      topCard: topRed7,
      activeColor: 'red',
      pendingDraw: 0,
      pendingDrawType: null,
      rules: 'classic',
      difficulty: 'hard',
      opponentCardCount: 5,
      rng: () => 0.2,
    });
    expect(botCombo.action).toBe('play');
    expect(botCombo.cardIds).toHaveLength(3);
    // Last card should be blue1 to match remaining blue 9!
    expect(botCombo.cardIds?.[2]).toBe('b_1_a');
  });
});
