/**
 * Серверные маршруты «УНО» (`/api/games/uno-deluxe/*`):
 * хранение партий в `game_matches` (`game_id = 'uno-deluxe'`), Zero-Card-Leak,
 * комбо-сброс, цепочка +2/+4, честный «УНО!», ставки на желание и реванши.
 */
import {
  canPlayUnoCard,
  canPlayUnoCombo,
  chooseUnoBotDecision,
  createUnoMatchSchema,
  dealInitialUnoHands,
  drawFromUnoDeck,
  formatUnoComboLabel,
  getPlayableUnoCardIds,
  isUnoActionCard,
  playUnoCardSchema,
  sortUnoHand,
  UNO_COLOR_LABELS,
  unoCallSchema,
  unoReactionSchema,
  type UnoBotStep,
  type UnoCard,
  type UnoColor,
  type UnoEventEntry,
  type UnoListResponse,
  type UnoMatchStateDto,
  type UnoMatchStatus,
  type UnoMatchSummaryDto,
  type UnoMode,
  type UnoPendingDrawType,
  type UnoRuleSet,
} from '@budget/shared';
import { and, desc, eq, inArray, or } from 'drizzle-orm';
import { type FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import { type AppDb } from '../db/index.js';
import { coupons, gameMatches, users, type GameMatchRow, type UserRow } from '../db/schema.js';
import { type AppEnv } from '../env.js';
import { HttpError } from '../lib/errors.js';
import { parseGameStateJson, pickCouponIconForWager } from '../lib/game-wager.js';
import { createRequireAuth } from '../plugins/auth.js';
import { type PushService } from '../push/service.js';
import { type RealtimeHub } from '../realtime/hub.js';

type PlayerRole = 'p1' | 'p2';

interface InternalEvent {
  by: PlayerRole;
  type: 'play' | 'draw' | 'pass' | 'uno' | 'catch' | 'penalty';
  card?: UnoCard;
  chosenColor?: UnoColor;
  count?: number;
  text: string;
  at: number;
}

interface InternalReaction {
  by: PlayerRole;
  text: string;
  at: number;
}

interface InternalPlayerStats {
  cardsPlayed: number;
  cardsDrawn: number;
  actionsPlayed: number;
  unoCatches: number;
}

interface InternalUnoState {
  rules: UnoRuleSet;
  deck: UnoCard[];
  discardPile: UnoCard[];
  activeColor: UnoColor;
  p1Hand: UnoCard[];
  p2Hand: UnoCard[];
  pendingDraw: number;
  pendingDrawType: UnoPendingDrawType | null;
  drawnCardId: string | null;
  unoDeclared: { p1: boolean; p2: boolean };
  unoVulnerable: PlayerRole | null;
  moveCount: number;
  recentEvents: InternalEvent[];
  lastReaction: InternalReaction | null;
  rematchMatchId: string | null;
  wager: string | null;
  wagerCouponId: string | null;
  stats: { p1: InternalPlayerStats; p2: InternalPlayerStats; maxStack: number };
}

const BOT_LABELS: Record<Exclude<UnoMode, 'pvp'>, string> = {
  bot_easy: 'Бот · лёгкий',
  bot_hard: 'Бот · сложный',
};

function otherRole(role: PlayerRole): PlayerRole {
  return role === 'p1' ? 'p2' : 'p1';
}

function getHand(state: InternalUnoState, role: PlayerRole): UnoCard[] {
  return role === 'p1' ? state.p1Hand : state.p2Hand;
}

function setHand(state: InternalUnoState, role: PlayerRole, hand: UnoCard[]): void {
  const sorted = sortUnoHand(hand);
  if (role === 'p1') state.p1Hand = sorted;
  else state.p2Hand = sorted;
}

function getTopCard(state: InternalUnoState): UnoCard {
  return state.discardPile[state.discardPile.length - 1]!;
}

function pushEvent(state: InternalUnoState, entry: InternalEvent): void {
  state.recentEvents = [...state.recentEvents, entry].slice(-12);
}

function createInitialUnoState(rules: UnoRuleSet, wager: string | null): InternalUnoState {
  const dealt = dealInitialUnoHands();
  return {
    rules,
    deck: dealt.deck,
    discardPile: dealt.discardPile,
    activeColor: dealt.activeColor,
    p1Hand: dealt.p1Hand,
    p2Hand: dealt.p2Hand,
    pendingDraw: 0,
    pendingDrawType: null,
    drawnCardId: null,
    unoDeclared: { p1: false, p2: false },
    unoVulnerable: null,
    moveCount: 0,
    recentEvents: [],
    lastReaction: null,
    rematchMatchId: null,
    wager,
    wagerCouponId: null,
    stats: {
      p1: { cardsPlayed: 0, cardsDrawn: 0, actionsPlayed: 0, unoCatches: 0 },
      p2: { cardsPlayed: 0, cardsDrawn: 0, actionsPlayed: 0, unoCatches: 0 },
      maxStack: 0,
    },
  };
}

function parseState(row: GameMatchRow): InternalUnoState {
  return parseGameStateJson<InternalUnoState>(row.stateJson, row.gameId);
}

function getUserRole(row: GameMatchRow, userId: string): PlayerRole | null {
  if (row.player1Id === userId) return 'p1';
  if (row.player2Id === userId) return 'p2';
  return null;
}

function resolveOpponentName(
  row: GameMatchRow,
  myRole: PlayerRole,
  usersMap: Map<string, UserRow>,
): string {
  if (row.mode !== 'pvp') {
    return BOT_LABELS[row.mode as Exclude<UnoMode, 'pvp'>] ?? 'Бот';
  }
  const oppId = myRole === 'p1' ? row.player2Id : row.player1Id;
  return (oppId ? usersMap.get(oppId)?.name : null) ?? 'Партнёр';
}

function resolveWinnerFlag(row: GameMatchRow, myRole: PlayerRole): boolean | null {
  if (row.status !== 'finished') return null;
  if (!row.winnerRole) return false;
  return row.winnerRole === myRole;
}

/**
 * STRICT ZERO-CARD-LEAK SANITIZER:
 * Never returns `deck`, full `discardPile`, or opponent's hand to any client.
 */
function sanitizeUnoStateForUser(
  row: GameMatchRow,
  userId: string,
  usersMap: Map<string, UserRow>,
  previousTopLimit = 2,
): UnoMatchStateDto {
  const role = getUserRole(row, userId);
  if (!role) throw new HttpError(403, 'Вы не участвуете в этом матче');

  const oppRole = otherRole(role);
  const state = parseState(row);
  const myHand = getHand(state, role);
  const oppHand = getHand(state, oppRole);
  const topCard = getTopCard(state);
  const isMyTurn = row.status === 'playing' && row.turnPlayer === role;
  const myDrawnCardId = isMyTurn ? state.drawnCardId : null;

  const playableCardIds = isMyTurn
    ? getPlayableUnoCardIds(
        myHand,
        topCard,
        state.activeColor,
        state.pendingDraw,
        state.pendingDrawType,
        state.rules,
        myDrawnCardId,
      )
    : [];

  const recentEvents: UnoEventEntry[] = state.recentEvents.map((e) => ({
    by: e.by === role ? 'me' : 'opponent',
    type: e.type,
    card: e.card,
    chosenColor: e.chosenColor,
    count: e.count,
    text: e.text,
    at: e.at,
  }));

  const myStats = state.stats[role];
  const oppStats = state.stats[oppRole];

  return {
    id: row.id,
    mode: row.mode as UnoMode,
    rules: state.rules,
    status: row.status as UnoMatchStatus,
    opponentName: resolveOpponentName(row, role, usersMap),
    isMyTurn,
    didIWin: resolveWinnerFlag(row, role),
    moveCount: state.moveCount,
    topCard,
    previousTopCards: state.discardPile.slice(
      Math.max(0, state.discardPile.length - 1 - previousTopLimit),
      state.discardPile.length - 1,
    ),
    activeColor: state.activeColor,
    deckCount: state.deck.length,
    pendingDraw: state.pendingDraw,
    pendingDrawType: state.pendingDrawType,
    myHand,
    playableCardIds,
    drawnCardId: myDrawnCardId,
    opponentCardCount: oppHand.length,
    myUnoDeclared: state.unoDeclared[role] && myHand.length === 1,
    opponentUnoDeclared: state.unoDeclared[oppRole] && oppHand.length === 1,
    canDeclareUno:
      row.status === 'playing' &&
      myHand.length === 1 &&
      !state.unoDeclared[role] &&
      state.unoVulnerable === role,
    canCatchOpponentUno:
      row.status === 'playing' && state.unoVulnerable === oppRole && oppHand.length === 1,
    recentEvents,
    lastReaction: state.lastReaction
      ? {
          by: state.lastReaction.by === role ? 'me' : 'opponent',
          text: state.lastReaction.text,
          at: state.lastReaction.at,
        }
      : null,
    rematchMatchId: state.rematchMatchId,
    wager: state.wager,
    wagerClaimed: Boolean(state.wagerCouponId),
    wagerCouponId: state.wagerCouponId,
    matchSummary:
      row.status === 'finished'
        ? {
            me: { ...myStats, cardsLeft: myHand.length },
            opponent: { ...oppStats, cardsLeft: oppHand.length },
            maxStack: state.stats.maxStack,
          }
        : null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    finishedAt: row.finishedAt,
  };
}

function summarizeUnoMatch(
  row: GameMatchRow,
  userId: string,
  usersMap: Map<string, UserRow>,
): UnoMatchSummaryDto {
  const role = getUserRole(row, userId) ?? 'p1';
  const oppRole = otherRole(role);
  const state = parseState(row);
  return {
    id: row.id,
    mode: row.mode as UnoMode,
    rules: state.rules,
    status: row.status as UnoMatchStatus,
    opponentName: resolveOpponentName(row, role, usersMap),
    isMyTurn: row.status === 'playing' && row.turnPlayer === role,
    myCardCount: getHand(state, role).length,
    opponentCardCount: getHand(state, oppRole).length,
    didIWin: resolveWinnerFlag(row, role),
    moveCount: state.moveCount,
    wager: state.wager,
    wagerClaimed: Boolean(state.wagerCouponId),
    updatedAt: row.updatedAt,
    finishedAt: row.finishedAt,
  };
}

function applyPlayCards(
  state: InternalUnoState,
  role: PlayerRole,
  actorName: string,
  cardIds: readonly string[],
  chosenColor: UnoColor | undefined,
  callUno: boolean | undefined,
  ts: number,
): {
  nextTurn: PlayerRole;
  finished: boolean;
  playedCards: UnoCard[];
  nextColor: UnoColor;
  eventText: string;
  penaltyDealt: number;
} {
  const oppRole = otherRole(role);
  const hand = getHand(state, role);
  const handMap = new Map(hand.map((c) => [c.id, c]));

  const cards: UnoCard[] = [];
  for (const id of cardIds) {
    const found = handMap.get(id);
    if (!found) throw new HttpError(400, 'Карта не найдена в руке');
    cards.push(found);
  }

  if (state.drawnCardId) {
    if (cards.length !== 1 || cards[0]!.id !== state.drawnCardId) {
      throw new HttpError(400, 'После добора можно сыграть только вытянутую карту или спасовать');
    }
  }

  const topCard = getTopCard(state);
  if (
    !canPlayUnoCombo(
      cards,
      topCard,
      state.activeColor,
      state.pendingDraw,
      state.pendingDrawType,
      state.rules,
    )
  ) {
    throw new HttpError(400, 'Эту комбинацию карт сейчас нельзя выложить');
  }

  const lastCard = cards[cards.length - 1]!;
  if (lastCard.color === 'wild' && !chosenColor) {
    throw new HttpError(400, 'Выберите цвет для чёрной карты');
  }

  // Opponent missed their window to catch a previous UNO if the turn progressed
  if (state.unoVulnerable === oppRole) {
    state.unoVulnerable = null;
  }

  // Remove played cards from hand & push onto discard pile in exact user order
  const playedIdSet = new Set(cardIds);
  const nextHand = hand.filter((c) => !playedIdSet.has(c.id));
  setHand(state, role, nextHand);
  for (const c of cards) {
    state.discardPile.push(c);
  }
  state.drawnCardId = null;
  state.moveCount += 1;

  const nextColor: UnoColor = lastCard.color === 'wild' ? chosenColor! : lastCard.color;
  state.activeColor = nextColor;

  state.stats[role].cardsPlayed += cards.length;
  for (const c of cards) {
    if (isUnoActionCard(c)) {
      state.stats[role].actionsPlayed += 1;
    }
  }

  // Handle UNO declaration / vulnerability when dropping down to 1 card
  if (nextHand.length === 1) {
    if (callUno) {
      state.unoDeclared[role] = true;
      state.unoVulnerable = null;
    } else {
      state.unoDeclared[role] = false;
      state.unoVulnerable = role;
    }
  } else {
    state.unoDeclared[role] = false;
    if (state.unoVulnerable === role) state.unoVulnerable = null;
  }

  const cardLabel = formatUnoComboLabel(cards, lastCard.color === 'wild' ? nextColor : undefined);

  // Check instant win
  if (nextHand.length === 0) {
    state.pendingDraw = 0;
    state.pendingDrawType = null;
    const text = `${actorName}: ${cardLabel} — победа!`;
    pushEvent(state, {
      by: role,
      type: 'play',
      card: lastCard,
      chosenColor: lastCard.color === 'wild' ? nextColor : undefined,
      count: cards.length,
      text,
      at: ts,
    });
    return {
      nextTurn: role,
      finished: true,
      playedCards: cards,
      nextColor,
      eventText: text,
      penaltyDealt: 0,
    };
  }

  let nextTurn: PlayerRole = oppRole;
  let extraSuffix = '';
  let penaltyDealt = 0;

  if (cards.length === 1 && (lastCard.value === 'skip' || lastCard.value === 'reverse')) {
    // Official 2-player UNO rule: Reverse acts as Skip -> actor plays again!
    nextTurn = role;
    extraSuffix = ' · ещё один ход!';
  } else if (cards.length === 1 && (lastCard.value === 'draw2' || lastCard.value === 'wild4')) {
    const addAmount = lastCard.value === 'draw2' ? 2 : 4;
    if (state.rules === 'stack') {
      state.pendingDraw += addAmount;
      state.pendingDrawType = lastCard.value;
      if (state.pendingDraw > state.stats.maxStack) {
        state.stats.maxStack = state.pendingDraw;
      }
      nextTurn = oppRole;
      extraSuffix = ` · на столе +${state.pendingDraw}`;
    } else {
      // Classic mode: opponent immediately draws penalty cards & loses their turn!
      const drawRes = drawFromUnoDeck(state.deck, state.discardPile, addAmount);
      state.deck = drawRes.deck;
      state.discardPile = drawRes.discardPile;
      penaltyDealt = drawRes.drawn.length;
      if (drawRes.drawn.length > 0) {
        setHand(state, oppRole, [...getHand(state, oppRole), ...drawRes.drawn]);
        state.stats[oppRole].cardsDrawn += drawRes.drawn.length;
        state.unoDeclared[oppRole] = false;
        if (state.unoVulnerable === oppRole) state.unoVulnerable = null;
      }
      if (addAmount > state.stats.maxStack) {
        state.stats.maxStack = addAmount;
      }
      nextTurn = role;
      extraSuffix = ` · соперник берёт +${drawRes.drawn.length}, ещё ход!`;
    }
  }

  const unoSuffix = nextHand.length === 1 && state.unoDeclared[role] ? ' · УНО!' : '';
  const eventText = `${actorName}: ${cardLabel}${extraSuffix}${unoSuffix}`;
  pushEvent(state, {
    by: role,
    type: 'play',
    card: lastCard,
    chosenColor: lastCard.color === 'wild' ? nextColor : undefined,
    count: cards.length,
    text: eventText,
    at: ts,
  });

  return {
    nextTurn,
    finished: false,
    playedCards: cards,
    nextColor,
    eventText,
    penaltyDealt,
  };
}

function executeBotTurns(
  state: InternalUnoState,
  mode: Exclude<UnoMode, 'pvp'>,
  ts: number,
): { nextTurn: PlayerRole; finished: boolean; botSteps: UnoBotStep[] } {
  const difficulty = mode === 'bot_hard' ? 'hard' : 'easy';
  const botName = BOT_LABELS[mode];
  const steps: UnoBotStep[] = [];
  let turn: PlayerRole = 'p2';
  let safety = 0;

  // Before playing, bot may catch human if human forgot to call UNO!
  if (state.unoVulnerable === 'p1' && state.p1Hand.length === 1) {
    const catchProb = difficulty === 'hard' ? 0.65 : 0.3;
    if (Math.random() < catchProb) {
      const drawRes = drawFromUnoDeck(state.deck, state.discardPile, 2);
      state.deck = drawRes.deck;
      state.discardPile = drawRes.discardPile;
      setHand(state, 'p1', [...state.p1Hand, ...drawRes.drawn]);
      state.stats.p1.cardsDrawn += drawRes.drawn.length;
      state.stats.p2.unoCatches += 1;
      state.unoVulnerable = null;
      state.unoDeclared.p1 = false;
      const text = `${botName} поймал вас на «УНО!» (+${drawRes.drawn.length})`;
      pushEvent(state, { by: 'p2', type: 'catch', count: drawRes.drawn.length, text, at: ts });
      steps.push({
        type: 'catch',
        count: drawRes.drawn.length,
        humanPenaltyCount: drawRes.drawn.length,
        text,
        opponentCardCountAfter: state.p2Hand.length,
        activeColorAfter: state.activeColor,
        topCardAfter: getTopCard(state),
        pendingDrawAfter: state.pendingDraw,
        opponentUnoAfter: state.unoDeclared.p2 && state.p2Hand.length === 1,
      });
    } else {
      // Bot didn't catch in time -> window closes once bot acts
      state.unoVulnerable = null;
    }
  }

  while (turn === 'p2' && safety < 14) {
    safety += 1;
    const topCard = getTopCard(state);
    const decision = chooseUnoBotDecision({
      hand: state.p2Hand,
      topCard,
      activeColor: state.activeColor,
      pendingDraw: state.pendingDraw,
      pendingDrawType: state.pendingDrawType,
      rules: state.rules,
      difficulty,
      opponentCardCount: state.p1Hand.length,
    });

    const botPlayIds =
      decision.cardIds && decision.cardIds.length > 0
        ? decision.cardIds
        : decision.cardId
          ? [decision.cardId]
          : [];

    if (decision.action === 'play' && botPlayIds.length > 0) {
      const res = applyPlayCards(
        state,
        'p2',
        botName,
        botPlayIds,
        decision.chosenColor,
        decision.callUno,
        ts + safety,
      );
      const lastPlayed = res.playedCards[res.playedCards.length - 1]!;
      steps.push({
        type: 'play',
        card: lastPlayed,
        cards: res.playedCards,
        chosenColor: lastPlayed.color === 'wild' ? res.nextColor : undefined,
        humanPenaltyCount: res.penaltyDealt > 0 ? res.penaltyDealt : undefined,
        text: res.eventText,
        opponentCardCountAfter: state.p2Hand.length,
        activeColorAfter: state.activeColor,
        topCardAfter: getTopCard(state),
        pendingDrawAfter: state.pendingDraw,
        opponentUnoAfter: state.unoDeclared.p2 && state.p2Hand.length === 1,
      });
      if (res.finished) {
        return { nextTurn: 'p2', finished: true, botSteps: steps };
      }
      turn = res.nextTurn;
      continue;
    }

    // Bot must draw (either stacked penalty or 1 regular card)
    if (state.pendingDraw > 0) {
      const count = state.pendingDraw;
      const drawRes = drawFromUnoDeck(state.deck, state.discardPile, count);
      state.deck = drawRes.deck;
      state.discardPile = drawRes.discardPile;
      setHand(state, 'p2', [...state.p2Hand, ...drawRes.drawn]);
      state.stats.p2.cardsDrawn += drawRes.drawn.length;
      state.pendingDraw = 0;
      state.pendingDrawType = null;
      state.unoDeclared.p2 = false;
      state.unoVulnerable = null;
      state.moveCount += 1;

      const text = `${botName} взял штраф +${drawRes.drawn.length}`;
      pushEvent(state, {
        by: 'p2',
        type: 'penalty',
        count: drawRes.drawn.length,
        text,
        at: ts + safety,
      });
      steps.push({
        type: 'penalty',
        count: drawRes.drawn.length,
        text,
        opponentCardCountAfter: state.p2Hand.length,
        activeColorAfter: state.activeColor,
        topCardAfter: getTopCard(state),
        pendingDrawAfter: 0,
        opponentUnoAfter: false,
      });
      turn = 'p1';
      break;
    }

    const drawRes = drawFromUnoDeck(state.deck, state.discardPile, 1);
    state.deck = drawRes.deck;
    state.discardPile = drawRes.discardPile;

    if (drawRes.drawn.length === 0) {
      const text = `Колода пуста — ${botName} передаёт ход`;
      pushEvent(state, { by: 'p2', type: 'pass', text, at: ts + safety });
      steps.push({
        type: 'pass',
        text,
        opponentCardCountAfter: state.p2Hand.length,
        activeColorAfter: state.activeColor,
        topCardAfter: getTopCard(state),
        pendingDrawAfter: 0,
        opponentUnoAfter: state.unoDeclared.p2 && state.p2Hand.length === 1,
      });
      turn = 'p1';
      break;
    }

    const drawnCard = drawRes.drawn[0]!;
    setHand(state, 'p2', [...state.p2Hand, drawnCard]);
    state.stats.p2.cardsDrawn += 1;
    state.unoDeclared.p2 = false;
    state.unoVulnerable = null;

    const canPlayDrawn = canPlayUnoCard(
      drawnCard,
      topCard,
      state.activeColor,
      0,
      null,
      state.rules,
    );

    if (canPlayDrawn) {
      const drawText = `${botName} добрал карту и сразу сыграл её`;
      steps.push({
        type: 'draw',
        count: 1,
        text: drawText,
        opponentCardCountAfter: state.p2Hand.length,
        activeColorAfter: state.activeColor,
        topCardAfter: topCard,
        pendingDrawAfter: 0,
        opponentUnoAfter: false,
      });
      const playChoice = chooseUnoBotDecision({
        hand: state.p2Hand,
        topCard,
        activeColor: state.activeColor,
        pendingDraw: 0,
        pendingDrawType: null,
        rules: state.rules,
        difficulty,
        opponentCardCount: state.p1Hand.length,
      });
      const res = applyPlayCards(
        state,
        'p2',
        botName,
        [drawnCard.id],
        playChoice.chosenColor,
        state.p2Hand.length === 2 &&
          (difficulty === 'hard' ? Math.random() < 0.9 : Math.random() < 0.65),
        ts + safety + 1,
      );
      const lastPlayed = res.playedCards[res.playedCards.length - 1]!;
      steps.push({
        type: 'play',
        card: lastPlayed,
        cards: res.playedCards,
        chosenColor: lastPlayed.color === 'wild' ? res.nextColor : undefined,
        humanPenaltyCount: res.penaltyDealt > 0 ? res.penaltyDealt : undefined,
        text: res.eventText,
        opponentCardCountAfter: state.p2Hand.length,
        activeColorAfter: state.activeColor,
        topCardAfter: getTopCard(state),
        pendingDrawAfter: state.pendingDraw,
        opponentUnoAfter: state.unoDeclared.p2 && state.p2Hand.length === 1,
      });
      if (res.finished) {
        return { nextTurn: 'p2', finished: true, botSteps: steps };
      }
      turn = res.nextTurn;
      continue;
    }

    state.moveCount += 1;
    const text = `${botName} взял 1 карту`;
    pushEvent(state, { by: 'p2', type: 'draw', count: 1, text, at: ts + safety });
    steps.push({
      type: 'draw',
      count: 1,
      text,
      opponentCardCountAfter: state.p2Hand.length,
      activeColorAfter: state.activeColor,
      topCardAfter: topCard,
      pendingDrawAfter: 0,
      opponentUnoAfter: false,
    });
    turn = 'p1';
    break;
  }

  // Safety cap reached (e.g. long chain of Skip/Reverse in 1v1): hand turn back so the match never deadlocks
  if (turn === 'p2') {
    const text = `${botName} завершает серию и передаёт ход`;
    pushEvent(state, { by: 'p2', type: 'pass', text, at: ts + safety + 1 });
    steps.push({
      type: 'pass',
      text,
      opponentCardCountAfter: state.p2Hand.length,
      activeColorAfter: state.activeColor,
      topCardAfter: getTopCard(state),
      pendingDrawAfter: state.pendingDraw,
      opponentUnoAfter: state.unoDeclared.p2 && state.p2Hand.length === 1,
    });
    turn = 'p1';
  }

  return { nextTurn: turn, finished: false, botSteps: steps };
}

export interface UnoRouteVariantOptions {
  gameId?: 'uno-deluxe';
  routePrefix?: string;
  gameTitle?: string;
  urlBase?: string;
  previousTopLimit?: number;
}

export function registerUnoRoutes(
  app: FastifyInstance,
  deps: { db: AppDb; env: AppEnv; hub: RealtimeHub; push: PushService; now?: () => number },
  variant: UnoRouteVariantOptions = {},
): void {
  const { db, env, hub, push } = deps;
  const now = deps.now ?? (() => Date.now());
  const requireAuth = createRequireAuth(db, env, now);
  const gameId = variant.gameId ?? 'uno-deluxe';
  const routePrefix = variant.routePrefix ?? '/api/games/uno-deluxe';
  const gameTitle = variant.gameTitle ?? 'УНО';
  const urlBase = variant.urlBase ?? '/games/uno-deluxe';
  const previousTopLimit = variant.previousTopLimit ?? 4;
  const sanitizeForUser = (row: GameMatchRow, uid: string, map: Map<string, UserRow>) =>
    sanitizeUnoStateForUser(row, uid, map, previousTopLimit);

  const loadUsersMap = (): Map<string, UserRow> => {
    const map = new Map<string, UserRow>();
    for (const u of db.select().from(users).all()) {
      map.set(u.id, u);
    }
    return map;
  };

  const loadUnoMatch = (matchId: string, conn: Pick<AppDb, 'select'> = db): GameMatchRow => {
    const row = conn
      .select()
      .from(gameMatches)
      .where(and(eq(gameMatches.id, matchId), eq(gameMatches.gameId, gameId)))
      .get();
    if (!row) throw new HttpError(404, `Партия ${gameTitle} не найдена`);
    return row;
  };

  const notifyUnoUpdate = (actorUserId: string, opts: { mode: string; finished?: boolean }) => {
    hub.broadcastSync({
      entities: opts.finished ? ['games', 'analytics'] : ['games'],
      actorId: actorUserId,
      onlyUserId: opts.mode === 'pvp' ? undefined : actorUserId,
    });
  };

  const insertNewUnoMatch = (params: {
    creatorId: string;
    mode: UnoMode;
    rules: UnoRuleSet;
    wager: string | null;
    partnerId: string | null;
  }): GameMatchRow => {
    const ts = now();
    const state = createInitialUnoState(params.rules, params.wager);

    const row: GameMatchRow = {
      id: randomUUID(),
      gameId,
      mode: params.mode,
      status: 'playing',
      player1Id: params.creatorId,
      player2Id: params.mode === 'pvp' ? params.partnerId : null,
      turnPlayer: 'p1',
      winnerRole: null,
      stateJson: JSON.stringify(state),
      createdAt: ts,
      updatedAt: ts,
      finishedAt: null,
    };

    db.transaction((tx) => {
      if (params.mode === 'pvp') {
        const activePvp = tx
          .select({ id: gameMatches.id })
          .from(gameMatches)
          .where(
            and(
              eq(gameMatches.gameId, gameId),
              eq(gameMatches.mode, 'pvp'),
              inArray(gameMatches.status, ['setup', 'playing']),
            ),
          )
          .get();
        if (activePvp) {
          throw new HttpError(
            409,
            'Уже идёт партия вдвоём — завершите или отмените текущую, прежде чем начинать новую',
          );
        }
      }
      tx.insert(gameMatches).values(row).run();
    });

    return row;
  };

  // GET <routePrefix>/matches
  app.get(`${routePrefix}/matches`, { preHandler: [requireAuth] }, async (request) => {
    const userId = request.currentUser.id;
    const usersMap = loadUsersMap();

    const rows = db
      .select()
      .from(gameMatches)
      .where(
        and(
          eq(gameMatches.gameId, gameId),
          or(eq(gameMatches.player1Id, userId), eq(gameMatches.player2Id, userId)),
        ),
      )
      .orderBy(desc(gameMatches.updatedAt))
      .limit(50)
      .all();

    const activeMatches: UnoMatchSummaryDto[] = [];
    const recentMatches: UnoMatchSummaryDto[] = [];
    let pvpWins = 0;
    let pvpLosses = 0;
    let botWins = 0;
    let botLosses = 0;
    const finishedChrono: boolean[] = [];

    for (const row of rows) {
      const summary = summarizeUnoMatch(row, userId, usersMap);
      if (row.status === 'playing') {
        activeMatches.push(summary);
      } else if (row.status === 'finished') {
        if (recentMatches.length < 15) recentMatches.push(summary);
        const won = Boolean(summary.didIWin);
        finishedChrono.push(won);
        if (row.mode === 'pvp') {
          if (won) pvpWins += 1;
          else pvpLosses += 1;
        } else {
          if (won) botWins += 1;
          else botLosses += 1;
        }
      }
    }

    let currentWinStreak = 0;
    for (const won of finishedChrono) {
      if (won) currentWinStreak += 1;
      else break;
    }

    const pendingTurnsCount = activeMatches.filter((m) => m.isMyTurn).length;

    const payload: UnoListResponse = {
      activeMatches,
      recentMatches,
      pendingTurnsCount,
      stats: { pvpWins, pvpLosses, botWins, botLosses, currentWinStreak },
    };
    return payload;
  });

  // POST <routePrefix>/matches
  app.post(`${routePrefix}/matches`, { preHandler: [requireAuth] }, async (request, reply) => {
    const body = createUnoMatchSchema.parse(request.body);
    const userId = request.currentUser.id;
    const usersMap = loadUsersMap();

    let partnerId: string | null = null;
    if (body.mode === 'pvp') {
      const partner = Array.from(usersMap.values()).find((u) => u.id !== userId);
      if (!partner) {
        throw new HttpError(400, 'Второй пользователь ещё не создан — пока можно играть с ботом');
      }
      partnerId = partner.id;
    }

    const wager = body.mode === 'pvp' ? (body.wager ?? null) : null;
    const row = insertNewUnoMatch({
      creatorId: userId,
      mode: body.mode,
      rules: body.rules,
      wager,
      partnerId,
    });

    notifyUnoUpdate(userId, { mode: body.mode });

    if (body.mode === 'pvp' && partnerId) {
      const rulesText = body.rules === 'stack' ? ' (Цепочка +2/+4)' : '';
      push.notifyPartner({
        actorId: userId,
        category: 'games',
        title: `${gameTitle}${rulesText}`,
        body: wager
          ? `${request.currentUser.name} приглашает в ${gameTitle} на желание: «${wager}»`
          : `${request.currentUser.name} начал(а) партию в ${gameTitle}!`,
        url: `${urlBase}?match=${row.id}`,
        tag: `game:${gameId}:${row.id}`,
      });
    }

    return reply.code(201).send({
      match: sanitizeForUser(row, userId, usersMap),
    });
  });

  // GET <routePrefix>/matches/:id
  app.get<{ Params: { id: string } }>(
    `${routePrefix}/matches/:id`,
    { preHandler: [requireAuth] },
    async (request) => {
      const row = loadUnoMatch(request.params.id);
      const usersMap = loadUsersMap();
      return {
        match: sanitizeForUser(row, request.currentUser.id, usersMap),
      };
    },
  );

  // POST <routePrefix>/matches/:id/play
  app.post<{ Params: { id: string } }>(
    `${routePrefix}/matches/:id/play`,
    { preHandler: [requireAuth] },
    async (request) => {
      const body = playUnoCardSchema.parse(request.body);
      const userId = request.currentUser.id;
      const usersMap = loadUsersMap();

      const { updated, state, role, nextTurn, status, botSteps } = db.transaction((tx) => {
        const row = loadUnoMatch(request.params.id, tx);

        const r = getUserRole(row, userId);
        if (!r) throw new HttpError(403, 'Вы не участвуете в этом матче');
        if (row.status !== 'playing') throw new HttpError(409, 'Матч уже завершён');
        if (row.turnPlayer !== r) throw new HttpError(409, 'Сейчас ход соперника');

        const st = parseState(row);
        const ts = now();
        const res = applyPlayCards(
          st,
          r,
          request.currentUser.name,
          body.cardIds,
          body.chosenColor,
          body.callUno,
          ts,
        );

        let nTurn = res.nextTurn;
        let stStatus: UnoMatchStatus = res.finished ? 'finished' : 'playing';
        let winnerRole: PlayerRole | null = res.finished ? r : null;
        let finishedAt: number | null = res.finished ? ts : null;
        let bSteps: UnoBotStep[] = [];

        if (stStatus === 'playing' && row.mode !== 'pvp' && nTurn === 'p2') {
          const botRes = executeBotTurns(st, row.mode as Exclude<UnoMode, 'pvp'>, ts + 10);
          bSteps = botRes.botSteps;
          nTurn = botRes.nextTurn;
          if (botRes.finished) {
            stStatus = 'finished';
            winnerRole = 'p2';
            finishedAt = ts + 20;
          }
        }

        const nextRow: GameMatchRow = {
          ...row,
          status: stStatus,
          turnPlayer: nTurn,
          winnerRole,
          stateJson: JSON.stringify(st),
          updatedAt: ts,
          finishedAt,
        };

        tx.update(gameMatches)
          .set({
            status: nextRow.status,
            turnPlayer: nextRow.turnPlayer,
            winnerRole: nextRow.winnerRole,
            stateJson: nextRow.stateJson,
            updatedAt: nextRow.updatedAt,
            finishedAt: nextRow.finishedAt,
          })
          .where(eq(gameMatches.id, row.id))
          .run();

        return {
          updated: nextRow,
          state: st,
          role: r,
          nextTurn: nTurn,
          status: stStatus,
          botSteps: bSteps,
        };
      });

      notifyUnoUpdate(userId, { mode: updated.mode, finished: status === 'finished' });

      if (updated.mode === 'pvp') {
        if (status === 'finished') {
          push.notifyPartner({
            actorId: userId,
            category: 'games',
            title: `${gameTitle} — партия завершена`,
            body: `${request.currentUser.name} выиграл(а) партию в ${gameTitle}!`,
            url: `${urlBase}?match=${updated.id}`,
            tag: `game:${gameId}:${updated.id}`,
          });
        } else if (nextTurn !== role) {
          const myLeft = getHand(state, role).length;
          const unoHint = myLeft === 1 && state.unoDeclared[role] ? ' (УНО!)' : '';
          push.notifyPartner({
            actorId: userId,
            category: 'games',
            title: `Ваш ход в ${gameTitle}`,
            body: `${request.currentUser.name} сделал(а) ход${unoHint} — активный цвет: ${UNO_COLOR_LABELS[state.activeColor]}`,
            url: `${urlBase}?match=${updated.id}`,
            tag: `game:${gameId}:${updated.id}`,
          });
        }
      }

      return {
        botSteps,
        match: sanitizeForUser(updated, userId, usersMap),
      };
    },
  );

  // POST <routePrefix>/matches/:id/draw
  app.post<{ Params: { id: string } }>(
    `${routePrefix}/matches/:id/draw`,
    { preHandler: [requireAuth] },
    async (request) => {
      const userId = request.currentUser.id;
      const usersMap = loadUsersMap();

      const { updated, role, nextTurn, drawnCard, canPlayDrawn, botSteps } = db.transaction(
        (tx) => {
          const row = loadUnoMatch(request.params.id, tx);

          const r = getUserRole(row, userId);
          if (!r) throw new HttpError(403, 'Вы не участвуете в этом матче');
          if (row.status !== 'playing') throw new HttpError(409, 'Матч уже завершён');
          if (row.turnPlayer !== r) throw new HttpError(409, 'Сейчас ход соперника');

          const st = parseState(row);
          if (st.drawnCardId) {
            throw new HttpError(409, 'Вы уже добрали карту — сыграйте её или нажмите «Пас»');
          }

          const ts = now();
          const oppRole = otherRole(r);
          if (st.unoVulnerable === oppRole) {
            st.unoVulnerable = null;
          }

          let nTurn: PlayerRole = r;
          let dCard: UnoCard | null = null;
          let canPlay = false;
          let stStatus: UnoMatchStatus = 'playing';
          let winnerRole: PlayerRole | null = null;
          let finishedAt: number | null = null;
          let bSteps: UnoBotStep[] = [];

          if (st.pendingDraw > 0) {
            // Accept stacked +2 / +4 penalty and pass turn
            const penalty = st.pendingDraw;
            const drawRes = drawFromUnoDeck(st.deck, st.discardPile, penalty);
            st.deck = drawRes.deck;
            st.discardPile = drawRes.discardPile;
            setHand(st, r, [...getHand(st, r), ...drawRes.drawn]);
            st.stats[r].cardsDrawn += drawRes.drawn.length;
            st.pendingDraw = 0;
            st.pendingDrawType = null;
            st.unoDeclared[r] = false;
            st.unoVulnerable = null;
            st.moveCount += 1;
            nTurn = oppRole;

            pushEvent(st, {
              by: r,
              type: 'penalty',
              count: drawRes.drawn.length,
              text: `${request.currentUser.name} взял(а) штраф +${drawRes.drawn.length}`,
              at: ts,
            });
          } else {
            const drawRes = drawFromUnoDeck(st.deck, st.discardPile, 1);
            st.deck = drawRes.deck;
            st.discardPile = drawRes.discardPile;

            if (drawRes.drawn.length === 0) {
              st.moveCount += 1;
              nTurn = oppRole;
              pushEvent(st, {
                by: r,
                type: 'pass',
                text: `Колода пуста — ход переходит дальше`,
                at: ts,
              });
            } else {
              dCard = drawRes.drawn[0]!;
              setHand(st, r, [...getHand(st, r), dCard]);
              st.stats[r].cardsDrawn += 1;
              st.unoDeclared[r] = false;
              st.unoVulnerable = null;

              canPlay = canPlayUnoCard(dCard, getTopCard(st), st.activeColor, 0, null, st.rules);

              if (canPlay) {
                st.drawnCardId = dCard.id;
                nTurn = r;
              } else {
                st.moveCount += 1;
                nTurn = oppRole;
                pushEvent(st, {
                  by: r,
                  type: 'draw',
                  count: 1,
                  text: `${request.currentUser.name} взял(а) 1 карту`,
                  at: ts,
                });
              }
            }
          }

          if (stStatus === 'playing' && row.mode !== 'pvp' && nTurn === 'p2') {
            const botRes = executeBotTurns(st, row.mode as Exclude<UnoMode, 'pvp'>, ts + 10);
            bSteps = botRes.botSteps;
            nTurn = botRes.nextTurn;
            if (botRes.finished) {
              stStatus = 'finished';
              winnerRole = 'p2';
              finishedAt = ts + 20;
            }
          }

          const nextRow: GameMatchRow = {
            ...row,
            status: stStatus,
            turnPlayer: nTurn,
            winnerRole,
            stateJson: JSON.stringify(st),
            updatedAt: ts,
            finishedAt,
          };

          tx.update(gameMatches)
            .set({
              status: nextRow.status,
              turnPlayer: nextRow.turnPlayer,
              winnerRole: nextRow.winnerRole,
              stateJson: nextRow.stateJson,
              updatedAt: nextRow.updatedAt,
              finishedAt: nextRow.finishedAt,
            })
            .where(eq(gameMatches.id, row.id))
            .run();

          return {
            updated: nextRow,
            role: r,
            nextTurn: nTurn,
            drawnCard: dCard,
            canPlayDrawn: canPlay,
            botSteps: bSteps,
          };
        },
      );

      notifyUnoUpdate(userId, { mode: updated.mode, finished: updated.status === 'finished' });

      if (updated.mode === 'pvp' && nextTurn !== role) {
        push.notifyPartner({
          actorId: userId,
          category: 'games',
          title: `Ваш ход в ${gameTitle}`,
          body: `${request.currentUser.name} добрал(а) карты — теперь ваш ход!`,
          url: `${urlBase}?match=${updated.id}`,
          tag: `game:${gameId}:${updated.id}`,
        });
      }

      return {
        drawnCard,
        canPlayDrawn,
        botSteps,
        match: sanitizeForUser(updated, userId, usersMap),
      };
    },
  );

  // POST <routePrefix>/matches/:id/pass
  app.post<{ Params: { id: string } }>(
    `${routePrefix}/matches/:id/pass`,
    { preHandler: [requireAuth] },
    async (request) => {
      const userId = request.currentUser.id;
      const usersMap = loadUsersMap();

      const { updated, botSteps } = db.transaction((tx) => {
        const row = loadUnoMatch(request.params.id, tx);

        const role = getUserRole(row, userId);
        if (!role) throw new HttpError(403, 'Вы не участвуете в этом матче');
        if (row.status !== 'playing') throw new HttpError(409, 'Матч уже завершён');
        if (row.turnPlayer !== role) throw new HttpError(409, 'Сейчас ход соперника');

        const state = parseState(row);
        if (!state.drawnCardId) {
          throw new HttpError(409, 'Спасовать можно только после добора карты');
        }

        const ts = now();
        state.drawnCardId = null;
        state.moveCount += 1;
        let nextTurn = otherRole(role);
        let status: UnoMatchStatus = 'playing';
        let winnerRole: PlayerRole | null = null;
        let finishedAt: number | null = null;
        let bSteps: UnoBotStep[] = [];

        pushEvent(state, {
          by: role,
          type: 'pass',
          text: `${request.currentUser.name} взял(а) карту и спасовал(а)`,
          at: ts,
        });

        if (row.mode !== 'pvp' && nextTurn === 'p2') {
          const botRes = executeBotTurns(state, row.mode as Exclude<UnoMode, 'pvp'>, ts + 10);
          bSteps = botRes.botSteps;
          nextTurn = botRes.nextTurn;
          if (botRes.finished) {
            status = 'finished';
            winnerRole = 'p2';
            finishedAt = ts + 20;
          }
        }

        const nextRow: GameMatchRow = {
          ...row,
          status,
          turnPlayer: nextTurn,
          winnerRole,
          stateJson: JSON.stringify(state),
          updatedAt: ts,
          finishedAt,
        };

        tx.update(gameMatches)
          .set({
            status: nextRow.status,
            turnPlayer: nextRow.turnPlayer,
            winnerRole: nextRow.winnerRole,
            stateJson: nextRow.stateJson,
            updatedAt: nextRow.updatedAt,
            finishedAt: nextRow.finishedAt,
          })
          .where(eq(gameMatches.id, row.id))
          .run();

        return { updated: nextRow, botSteps: bSteps };
      });

      notifyUnoUpdate(userId, { mode: updated.mode, finished: updated.status === 'finished' });

      if (updated.mode === 'pvp') {
        push.notifyPartner({
          actorId: userId,
          category: 'games',
          title: `Ваш ход в ${gameTitle}`,
          body: `${request.currentUser.name} спасовал(а) — теперь ваш ход!`,
          url: `${urlBase}?match=${updated.id}`,
          tag: `game:${gameId}:${updated.id}`,
        });
      }

      return {
        botSteps,
        match: sanitizeForUser(updated, userId, usersMap),
      };
    },
  );

  // POST <routePrefix>/matches/:id/uno — declare UNO or catch opponent (+2)
  app.post<{ Params: { id: string } }>(
    `${routePrefix}/matches/:id/uno`,
    { preHandler: [requireAuth] },
    async (request) => {
      const body = unoCallSchema.parse(request.body);
      const userId = request.currentUser.id;
      const usersMap = loadUsersMap();

      const updated = db.transaction((tx) => {
        const row = loadUnoMatch(request.params.id, tx);

        const role = getUserRole(row, userId);
        if (!role) throw new HttpError(403, 'Вы не участвуете в этом матче');
        if (row.status !== 'playing') throw new HttpError(409, 'Матч уже завершён');

        const state = parseState(row);
        const oppRole = otherRole(role);
        const ts = now();

        if (body.action === 'declare') {
          if (getHand(state, role).length !== 1) {
            throw new HttpError(409, 'Кричать «УНО!» можно только когда осталась 1 карта');
          }
          state.unoDeclared[role] = true;
          if (state.unoVulnerable === role) state.unoVulnerable = null;
          pushEvent(state, {
            by: role,
            type: 'uno',
            text: `${request.currentUser.name} крикнул(а) «УНО!»`,
            at: ts,
          });
        } else {
          if (state.unoVulnerable !== oppRole || getHand(state, oppRole).length !== 1) {
            throw new HttpError(409, 'Соперника сейчас нельзя поймать на «УНО!»');
          }
          const drawRes = drawFromUnoDeck(state.deck, state.discardPile, 2);
          state.deck = drawRes.deck;
          state.discardPile = drawRes.discardPile;
          setHand(state, oppRole, [...getHand(state, oppRole), ...drawRes.drawn]);
          state.stats[oppRole].cardsDrawn += drawRes.drawn.length;
          state.stats[role].unoCatches += 1;
          state.unoVulnerable = null;
          state.unoDeclared[oppRole] = false;
          pushEvent(state, {
            by: role,
            type: 'catch',
            count: drawRes.drawn.length,
            text: `${request.currentUser.name} поймал(а) соперника на «УНО!» (+${drawRes.drawn.length})`,
            at: ts,
          });
        }

        const nextRow: GameMatchRow = {
          ...row,
          stateJson: JSON.stringify(state),
          updatedAt: ts,
        };
        tx.update(gameMatches)
          .set({ stateJson: nextRow.stateJson, updatedAt: nextRow.updatedAt })
          .where(eq(gameMatches.id, row.id))
          .run();

        return nextRow;
      });

      notifyUnoUpdate(userId, { mode: updated.mode });

      if (updated.mode === 'pvp') {
        push.notifyPartner({
          actorId: userId,
          category: 'games',
          title:
            body.action === 'declare' ? `${gameTitle}: УНО!` : `${gameTitle}: поймали на УНО! (+2)`,
          body:
            body.action === 'declare'
              ? `${request.currentUser.name} крикнул(а) «УНО!» — осталась 1 карта`
              : `${request.currentUser.name} поймал(а) вас на «УНО!» — штраф +2 карты`,
          url: `${urlBase}?match=${updated.id}`,
          tag: `game:${gameId}:${updated.id}`,
        });
      }

      return {
        match: sanitizeForUser(updated, userId, usersMap),
      };
    },
  );

  // POST <routePrefix>/matches/:id/reaction
  app.post<{ Params: { id: string } }>(
    `${routePrefix}/matches/:id/reaction`,
    { preHandler: [requireAuth] },
    async (request) => {
      const body = unoReactionSchema.parse(request.body);
      const userId = request.currentUser.id;
      const usersMap = loadUsersMap();

      const updated = db.transaction((tx) => {
        const row = loadUnoMatch(request.params.id, tx);

        const role = getUserRole(row, userId);
        if (!role) throw new HttpError(403, 'Вы не участвуете в этом матче');

        const state = parseState(row);
        const ts = now();
        state.lastReaction = { by: role, text: body.text, at: ts };

        const nextRow: GameMatchRow = {
          ...row,
          stateJson: JSON.stringify(state),
          updatedAt: ts,
        };
        tx.update(gameMatches)
          .set({ stateJson: nextRow.stateJson, updatedAt: nextRow.updatedAt })
          .where(eq(gameMatches.id, row.id))
          .run();

        return nextRow;
      });

      notifyUnoUpdate(userId, { mode: updated.mode });

      return {
        match: sanitizeForUser(updated, userId, usersMap),
      };
    },
  );

  // POST <routePrefix>/matches/:id/surrender
  app.post<{ Params: { id: string } }>(
    `${routePrefix}/matches/:id/surrender`,
    { preHandler: [requireAuth] },
    async (request) => {
      const userId = request.currentUser.id;
      const usersMap = loadUsersMap();

      const { updated, changed } = db.transaction((tx) => {
        const row = loadUnoMatch(request.params.id, tx);

        const role = getUserRole(row, userId);
        if (!role) throw new HttpError(403, 'Вы не участвуете в этом матче');
        if (row.status === 'finished' || row.status === 'abandoned') {
          return { updated: row, changed: false };
        }

        const state = parseState(row);
        const ts = now();
        // If nobody made a single move yet, cleanly cancel (abandoned) so no fake win/wager happens
        const noMovesYet = state.moveCount === 0;
        const nextStatus: UnoMatchStatus = noMovesYet ? 'abandoned' : 'finished';
        const winnerRole: PlayerRole | null = noMovesYet ? null : otherRole(role);

        const nextRow: GameMatchRow = {
          ...row,
          status: nextStatus,
          winnerRole,
          updatedAt: ts,
          finishedAt: ts,
        };
        tx.update(gameMatches)
          .set({
            status: nextRow.status,
            winnerRole: nextRow.winnerRole,
            updatedAt: nextRow.updatedAt,
            finishedAt: nextRow.finishedAt,
          })
          .where(eq(gameMatches.id, row.id))
          .run();

        return { updated: nextRow, changed: true };
      });

      if (changed) {
        notifyUnoUpdate(userId, { mode: updated.mode, finished: updated.status === 'finished' });
      }

      return {
        match: sanitizeForUser(updated, userId, usersMap),
      };
    },
  );

  // POST <routePrefix>/matches/:id/rematch
  app.post<{ Params: { id: string } }>(
    `${routePrefix}/matches/:id/rematch`,
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const userId = request.currentUser.id;
      const usersMap = loadUsersMap();

      const result = db.transaction((tx) => {
        const row = loadUnoMatch(request.params.id, tx);

        const role = getUserRole(row, userId);
        if (!role) throw new HttpError(403, 'Вы не участвуете в этом матче');
        if (row.status !== 'finished') {
          throw new HttpError(409, 'Реванш доступен только после окончания партии');
        }

        const state = parseState(row);
        if (state.rematchMatchId) {
          const existing = tx
            .select()
            .from(gameMatches)
            .where(and(eq(gameMatches.id, state.rematchMatchId), eq(gameMatches.gameId, gameId)))
            .get();
          if (existing) {
            return {
              match: existing,
              createdNew: false,
              mode: row.mode as UnoMode,
              partnerId: null as string | null,
            };
          }
        }

        const partnerId =
          row.mode === 'pvp' ? (role === 'p1' ? row.player2Id : row.player1Id) : null;

        if (row.mode === 'pvp') {
          const activePvp = tx
            .select({ id: gameMatches.id })
            .from(gameMatches)
            .where(
              and(
                eq(gameMatches.gameId, gameId),
                eq(gameMatches.mode, 'pvp'),
                inArray(gameMatches.status, ['setup', 'playing']),
              ),
            )
            .get();
          if (activePvp) {
            throw new HttpError(
              409,
              'Уже идёт партия вдвоём — завершите или отмените текущую, прежде чем начинать новую',
            );
          }
        }

        // Wager is NOT automatically copied to rematch
        const ts = now();
        const rematchState = createInitialUnoState(state.rules, null);
        const rematchRow: GameMatchRow = {
          id: randomUUID(),
          gameId,
          mode: row.mode as UnoMode,
          status: 'playing',
          player1Id: userId,
          player2Id: row.mode === 'pvp' ? partnerId : null,
          turnPlayer: 'p1',
          winnerRole: null,
          stateJson: JSON.stringify(rematchState),
          createdAt: ts,
          updatedAt: ts,
          finishedAt: null,
        };
        tx.insert(gameMatches).values(rematchRow).run();

        state.rematchMatchId = rematchRow.id;
        tx.update(gameMatches)
          .set({ stateJson: JSON.stringify(state), updatedAt: ts })
          .where(eq(gameMatches.id, row.id))
          .run();

        return {
          match: rematchRow,
          createdNew: true,
          mode: row.mode as UnoMode,
          partnerId,
        };
      });

      if (!result.createdNew) {
        return reply.code(200).send({
          match: sanitizeForUser(result.match, userId, usersMap),
        });
      }

      notifyUnoUpdate(userId, { mode: result.mode });

      if (result.mode === 'pvp' && result.partnerId) {
        push.notifyPartner({
          actorId: userId,
          category: 'games',
          title: `Реванш в ${gameTitle}!`,
          body: `${request.currentUser.name} предлагает реванш в ${gameTitle}`,
          url: `${urlBase}?match=${result.match.id}`,
          tag: `game:${gameId}:${result.match.id}`,
        });
      }

      return reply.code(201).send({
        match: sanitizeForUser(result.match, userId, usersMap),
      });
    },
  );

  // POST <routePrefix>/matches/:id/claim-wager — Winner creates real coupon in Together -> Coupons
  app.post<{ Params: { id: string } }>(
    `${routePrefix}/matches/:id/claim-wager`,
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const userId = request.currentUser.id;
      const usersMap = loadUsersMap();
      const row = loadUnoMatch(request.params.id);

      const role = getUserRole(row, userId);
      if (!role) throw new HttpError(403, 'Вы не участвуете в этом матче');
      if (row.mode !== 'pvp') {
        throw new HttpError(400, 'Желания доступны только в партиях вдвоём');
      }
      if (row.status !== 'finished') {
        throw new HttpError(409, 'Забрать купон можно только после завершённой партии');
      }
      if (row.winnerRole !== role) {
        throw new HttpError(403, 'Забрать купон может только победитель партии');
      }

      const loserId = role === 'p1' ? row.player2Id : row.player1Id;
      if (!loserId) throw new HttpError(400, 'Не найден партнёр для создания купона');

      const ts = now();
      const couponId = randomUUID();
      let updatedRow!: GameMatchRow;
      let wagerText = '';

      db.transaction((tx) => {
        const fresh = tx
          .select()
          .from(gameMatches)
          .where(and(eq(gameMatches.id, row.id), eq(gameMatches.gameId, gameId)))
          .get();
        if (!fresh) throw new HttpError(404, `Партия ${gameTitle} не найдена`);
        const freshState = parseState(fresh);
        if (!freshState.wager) {
          throw new HttpError(400, 'Эта партия была без желания на кону');
        }
        if (freshState.wagerCouponId) {
          throw new HttpError(409, 'Купон за эту партию уже получен');
        }

        wagerText = freshState.wager;
        tx.insert(coupons)
          .values({
            id: couponId,
            title: wagerText,
            description: `Выиграно в «${gameTitle}»`,
            icon: pickCouponIconForWager(wagerText),
            fromUserId: loserId,
            toUserId: userId,
            status: 'active',
            redeemedAt: null,
            fulfilledAt: null,
            createdAt: ts,
            updatedAt: ts,
          })
          .run();

        freshState.wagerCouponId = couponId;
        const nextJson = JSON.stringify(freshState);
        tx.update(gameMatches)
          .set({ stateJson: nextJson, updatedAt: ts })
          .where(eq(gameMatches.id, row.id))
          .run();

        updatedRow = { ...fresh, stateJson: nextJson, updatedAt: ts };
      });

      hub.broadcastSync({
        entities: ['games', 'together'],
        actorId: userId,
      });

      push.notifyPartner({
        actorId: userId,
        category: 'notesAndCoupons',
        title: `Купон за победу в ${gameTitle}`,
        body: `${request.currentUser.name} забрал(а) купон: «${wagerText}»`,
        url: '/together?tab=coupons',
        tag: `coupon:${couponId}`,
      });

      return reply.code(201).send({
        couponId,
        match: sanitizeForUser(updatedRow, userId, usersMap),
      });
    },
  );
}
