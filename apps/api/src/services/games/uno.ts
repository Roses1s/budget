/**
 * Доменная логика и Zero-Card-Leak санитайзер «УНО» (`game_id = 'uno-deluxe'`):
 * раздача, валидация комбо и цепочек +2/+4, честный «УНО!», ход бота
 * (включая полную руку при выборе цвета после добора и предохранитель safety=14).
 */
import {
  canPlayUnoCard,
  canPlayUnoCombo,
  chooseUnoBotDecision,
  dealInitialUnoHands,
  drawFromUnoDeck,
  formatUnoComboLabel,
  getPlayableUnoCardIds,
  isUnoActionCard,
  pickBestColorForHand,
  sortUnoHand,
  type UnoBotReplayStart,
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
import { randomUUID } from 'node:crypto';
import { gameMatches, type GameMatchRow } from '../../db/schema.js';
import { compareMatchesByFinishedDesc } from './lobby-stats.js';
import { HttpError } from '../../lib/errors.js';
import {
  assertGameParticipant,
  assertNoActivePvpMatch,
  otherGameRole,
  type GameDbLike,
  type GamePlayerRole,
  type PublicUsersMap,
} from '../../lib/game-routes.js';
import { parseGameStateJson, type InternalGameReaction } from '../../lib/game-wager.js';

export const UNO_SLUG = 'uno-deluxe' as const;
export const UNO_PREVIOUS_TOP_LIMIT = 4;

export interface InternalUnoEvent {
  by: GamePlayerRole;
  type: 'play' | 'draw' | 'pass' | 'uno' | 'catch' | 'penalty';
  card?: UnoCard;
  chosenColor?: UnoColor;
  count?: number;
  text: string;
  at: number;
}

export interface InternalUnoPlayerStats {
  cardsPlayed: number;
  cardsDrawn: number;
  actionsPlayed: number;
  unoCatches: number;
}

export interface InternalUnoState {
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
  unoVulnerable: GamePlayerRole | null;
  moveCount: number;
  recentEvents: InternalUnoEvent[];
  lastReaction: InternalGameReaction | null;
  rematchMatchId: string | null;
  wager: string | null;
  wagerCouponId: string | null;
  stats: { p1: InternalUnoPlayerStats; p2: InternalUnoPlayerStats; maxStack: number };
}

const BOT_LABELS: Record<Exclude<UnoMode, 'pvp'>, string> = {
  bot_easy: 'Бот · лёгкий',
  bot_hard: 'Бот · сложный',
};

export function getUnoHand(state: InternalUnoState, role: GamePlayerRole): UnoCard[] {
  return role === 'p1' ? state.p1Hand : state.p2Hand;
}

function setUnoHand(state: InternalUnoState, role: GamePlayerRole, hand: UnoCard[]): void {
  const sorted = sortUnoHand(hand);
  if (role === 'p1') state.p1Hand = sorted;
  else state.p2Hand = sorted;
}

function getTopCard(state: InternalUnoState): UnoCard {
  return state.discardPile[state.discardPile.length - 1]!;
}

function pushEvent(state: InternalUnoState, entry: InternalUnoEvent): void {
  state.recentEvents = [...state.recentEvents, entry].slice(-12);
}

export function createInitialUnoState(rules: UnoRuleSet, wager: string | null): InternalUnoState {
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

const EMPTY_UNO_PLAYER_STATS: InternalUnoPlayerStats = {
  cardsPlayed: 0,
  cardsDrawn: 0,
  actionsPlayed: 0,
  unoCatches: 0,
};

export function parseUnoState(row: GameMatchRow): InternalUnoState {
  const parsed = parseGameStateJson<InternalUnoState>(row.stateJson, row.gameId);
  return {
    ...parsed,
    rules: parsed.rules ?? 'classic',
    pendingDraw: parsed.pendingDraw ?? 0,
    pendingDrawType: parsed.pendingDrawType ?? null,
    drawnCardId: parsed.drawnCardId ?? null,
    unoDeclared: {
      p1: Boolean(parsed.unoDeclared?.p1),
      p2: Boolean(parsed.unoDeclared?.p2),
    },
    unoVulnerable: parsed.unoVulnerable ?? null,
    moveCount: parsed.moveCount ?? 0,
    recentEvents: Array.isArray(parsed.recentEvents) ? parsed.recentEvents : [],
    lastReaction: parsed.lastReaction ?? null,
    rematchMatchId: parsed.rematchMatchId ?? null,
    wager: parsed.wager ?? null,
    wagerCouponId: parsed.wagerCouponId ?? null,
    stats: {
      p1: { ...EMPTY_UNO_PLAYER_STATS, ...parsed.stats?.p1 },
      p2: { ...EMPTY_UNO_PLAYER_STATS, ...parsed.stats?.p2 },
      maxStack: parsed.stats?.maxStack ?? 0,
    },
  };
}

function resolveOpponentName(
  row: GameMatchRow,
  myRole: GamePlayerRole,
  usersMap: PublicUsersMap,
): string {
  if (row.mode !== 'pvp') {
    return BOT_LABELS[row.mode as Exclude<UnoMode, 'pvp'>] ?? 'Бот';
  }
  const oppId = myRole === 'p1' ? row.player2Id : row.player1Id;
  return (oppId ? usersMap.get(oppId)?.name : null) ?? 'Партнёр';
}

function resolveWinnerFlag(row: GameMatchRow, myRole: GamePlayerRole): boolean | null {
  if (row.status !== 'finished') return null;
  if (!row.winnerRole) return null;
  return row.winnerRole === myRole;
}

/**
 * STRICT ZERO-CARD-LEAK SANITIZER:
 * Never returns `deck`, full `discardPile`, or opponent's hand to any client.
 */
export function sanitizeUnoStateForUser(
  row: GameMatchRow,
  userId: string,
  usersMap: PublicUsersMap,
  previousTopLimit = UNO_PREVIOUS_TOP_LIMIT,
): UnoMatchStateDto {
  const role = assertGameParticipant(UNO_SLUG, row, userId);
  const oppRole = otherGameRole(role);
  const state = parseUnoState(row);
  const myHand = getUnoHand(state, role);
  const oppHand = getUnoHand(state, oppRole);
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
          senderName:
            state.lastReaction.by === role
              ? (usersMap.get(userId)?.name ?? 'Вы')
              : resolveOpponentName(row, role, usersMap),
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
            me: {
              cardsPlayed: state.stats[role].cardsPlayed,
              cardsDrawn: state.stats[role].cardsDrawn,
              actionsPlayed: state.stats[role].actionsPlayed,
            },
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
  usersMap: PublicUsersMap,
): UnoMatchSummaryDto {
  const role = assertGameParticipant(UNO_SLUG, row, userId);
  const oppRole = otherGameRole(role);
  const state = parseUnoState(row);
  const oppHand = getUnoHand(state, oppRole);
  return {
    id: row.id,
    mode: row.mode as UnoMode,
    rules: state.rules,
    status: row.status as UnoMatchStatus,
    opponentName: resolveOpponentName(row, role, usersMap),
    isMyTurn: row.status === 'playing' && row.turnPlayer === role,
    canCatchOpponentUno:
      row.status === 'playing' && state.unoVulnerable === oppRole && oppHand.length === 1,
    myCardCount: getUnoHand(state, role).length,
    opponentCardCount: oppHand.length,
    didIWin: resolveWinnerFlag(row, role),
    moveCount: state.moveCount,
    wager: state.wager,
    wagerClaimed: Boolean(state.wagerCouponId),
    updatedAt: row.updatedAt,
    finishedAt: row.finishedAt,
  };
}

export function buildUnoListResponse(
  rows: GameMatchRow[],
  userId: string,
  usersMap: PublicUsersMap,
): UnoListResponse {
  const activeMatches: UnoMatchSummaryDto[] = [];
  const recentMatches: UnoMatchSummaryDto[] = [];
  let pvpWins = 0;
  let pvpLosses = 0;
  let botWins = 0;
  let botLosses = 0;
  const pvpFinishedChrono: boolean[] = [];

  const finishedEntries: Array<{
    row: GameMatchRow;
    summary: UnoMatchSummaryDto;
  }> = [];

  for (const row of rows) {
    const summary = summarizeUnoMatch(row, userId, usersMap);
    if (row.status === 'playing') {
      activeMatches.push(summary);
    } else if (row.status === 'finished') {
      finishedEntries.push({ row, summary });
    }
  }

  finishedEntries.sort((a, b) => compareMatchesByFinishedDesc(a.row, b.row));
  for (const { row, summary } of finishedEntries) {
    if (recentMatches.length < 15) recentMatches.push(summary);
    const won = Boolean(summary.didIWin);
    if (row.mode === 'pvp') {
      pvpFinishedChrono.push(won);
      if (won) pvpWins += 1;
      else pvpLosses += 1;
    } else if (won) {
      botWins += 1;
    } else {
      botLosses += 1;
    }
  }

  let currentWinStreak = 0;
  for (const won of pvpFinishedChrono) {
    if (won) currentWinStreak += 1;
    else break;
  }

  return {
    activeMatches,
    recentMatches,
    pendingTurnsCount: activeMatches.filter((m) => m.isMyTurn || m.canCatchOpponentUno).length,
    stats: { pvpWins, pvpLosses, botWins, botLosses, currentWinStreak },
  };
}

export function insertNewUnoMatch(
  tx: GameDbLike,
  params: {
    creatorId: string;
    mode: UnoMode;
    rules: UnoRuleSet;
    wager: string | null;
    partnerId: string | null;
    timestamp: number;
  },
): GameMatchRow {
  if (params.mode === 'pvp') {
    if (!params.partnerId) {
      throw new HttpError(400, 'Партнёр ещё не создан в приложении');
    }
    assertNoActivePvpMatch(
      tx,
      UNO_SLUG,
      'Уже идёт партия вдвоём — завершите или отмените текущую, прежде чем начинать новую',
    );
  }

  const state = createInitialUnoState(params.rules, params.wager);
  const row: GameMatchRow = {
    id: randomUUID(),
    gameId: UNO_SLUG,
    mode: params.mode,
    status: 'playing',
    player1Id: params.creatorId,
    player2Id: params.mode === 'pvp' ? params.partnerId : null,
    turnPlayer: 'p1',
    winnerRole: null,
    stateJson: JSON.stringify(state),
    createdAt: params.timestamp,
    updatedAt: params.timestamp,
    finishedAt: null,
  };
  tx.insert(gameMatches).values(row).run();
  return row;
}

export function applyPlayCards(
  state: InternalUnoState,
  role: GamePlayerRole,
  actorName: string,
  cardIds: readonly string[],
  chosenColor: UnoColor | undefined,
  callUno: boolean | undefined,
  ts: number,
): {
  nextTurn: GamePlayerRole;
  finished: boolean;
  playedCards: UnoCard[];
  nextColor: UnoColor;
  eventText: string;
  penaltyDealt: number;
} {
  const oppRole = otherGameRole(role);
  const hand = getUnoHand(state, role);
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

  if (state.unoVulnerable === oppRole) {
    state.unoVulnerable = null;
  }

  const playedIdSet = new Set(cardIds);
  const nextHand = hand.filter((c) => !playedIdSet.has(c.id));
  setUnoHand(state, role, nextHand);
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

  let nextTurn: GamePlayerRole = oppRole;
  let extraSuffix = '';
  let penaltyDealt = 0;

  if (cards.length === 1 && (lastCard.value === 'skip' || lastCard.value === 'reverse')) {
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
      const drawRes = drawFromUnoDeck(state.deck, state.discardPile, addAmount);
      state.deck = drawRes.deck;
      state.discardPile = drawRes.discardPile;
      penaltyDealt = drawRes.drawn.length;
      if (drawRes.drawn.length > 0) {
        setUnoHand(state, oppRole, [...getUnoHand(state, oppRole), ...drawRes.drawn]);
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

  return { nextTurn, finished: false, playedCards: cards, nextColor, eventText, penaltyDealt };
}

export function executeUnoBotTurns(
  state: InternalUnoState,
  mode: Exclude<UnoMode, 'pvp'>,
  ts: number,
): { nextTurn: GamePlayerRole; finished: boolean; botSteps: UnoBotStep[]; lastEventTs: number } {
  const difficulty = mode === 'bot_hard' ? 'hard' : 'easy';
  const botName = BOT_LABELS[mode];
  const steps: UnoBotStep[] = [];
  let turn: GamePlayerRole = 'p2';
  let safety = 0;
  let eventTs = ts;
  const nextEventTs = () => {
    eventTs += 1;
    return eventTs;
  };

  if (state.unoVulnerable === 'p1' && state.p1Hand.length === 1) {
    const catchProb = difficulty === 'hard' ? 0.65 : 0.3;
    if (Math.random() < catchProb) {
      const drawRes = drawFromUnoDeck(state.deck, state.discardPile, 2);
      state.deck = drawRes.deck;
      state.discardPile = drawRes.discardPile;
      setUnoHand(state, 'p1', [...state.p1Hand, ...drawRes.drawn]);
      state.stats.p1.cardsDrawn += drawRes.drawn.length;
      state.stats.p2.unoCatches += 1;
      state.unoVulnerable = null;
      if (drawRes.drawn.length > 0) state.unoDeclared.p1 = false;
      const text = `${botName} поймал вас на «УНО!» (+${drawRes.drawn.length})`;
      pushEvent(state, {
        by: 'p2',
        type: 'catch',
        count: drawRes.drawn.length,
        text,
        at: nextEventTs(),
      });
      steps.push({
        type: 'catch',
        count: drawRes.drawn.length,
        humanPenaltyCount: drawRes.drawn.length,
        text,
        opponentCardCountAfter: state.p2Hand.length,
        activeColorAfter: state.activeColor,
        topCardAfter: getTopCard(state),
        deckCountAfter: state.deck.length,
        pendingDrawAfter: state.pendingDraw,
        opponentUnoAfter: state.unoDeclared.p2 && state.p2Hand.length === 1,
      });
    } else {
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

    const botPlayIds = decision.action === 'play' ? decision.cardIds : [];

    if (decision.action === 'play' && botPlayIds.length > 0) {
      const res = applyPlayCards(
        state,
        'p2',
        botName,
        botPlayIds,
        decision.chosenColor,
        decision.callUno,
        nextEventTs(),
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
        deckCountAfter: state.deck.length,
        pendingDrawAfter: state.pendingDraw,
        opponentUnoAfter: state.unoDeclared.p2 && state.p2Hand.length === 1,
      });
      if (res.finished) {
        return { nextTurn: 'p2', finished: true, botSteps: steps, lastEventTs: eventTs };
      }
      turn = res.nextTurn;
      continue;
    }

    if (state.pendingDraw > 0) {
      const drawRes = drawFromUnoDeck(state.deck, state.discardPile, state.pendingDraw);
      state.deck = drawRes.deck;
      state.discardPile = drawRes.discardPile;
      setUnoHand(state, 'p2', [...state.p2Hand, ...drawRes.drawn]);
      state.stats.p2.cardsDrawn += drawRes.drawn.length;
      state.pendingDraw = 0;
      state.pendingDrawType = null;
      if (drawRes.drawn.length > 0) state.unoDeclared.p2 = false;
      state.unoVulnerable = null;
      state.moveCount += 1;

      const text = `${botName} взял штраф +${drawRes.drawn.length}`;
      pushEvent(state, {
        by: 'p2',
        type: 'penalty',
        count: drawRes.drawn.length,
        text,
        at: nextEventTs(),
      });
      steps.push({
        type: 'penalty',
        count: drawRes.drawn.length,
        text,
        opponentCardCountAfter: state.p2Hand.length,
        activeColorAfter: state.activeColor,
        topCardAfter: getTopCard(state),
        deckCountAfter: state.deck.length,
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
      state.moveCount += 1;
      const text = `Колода пуста — ${botName} передаёт ход`;
      pushEvent(state, { by: 'p2', type: 'pass', text, at: nextEventTs() });
      steps.push({
        type: 'pass',
        text,
        opponentCardCountAfter: state.p2Hand.length,
        activeColorAfter: state.activeColor,
        topCardAfter: getTopCard(state),
        deckCountAfter: state.deck.length,
        pendingDrawAfter: 0,
        opponentUnoAfter: state.unoDeclared.p2 && state.p2Hand.length === 1,
      });
      turn = 'p1';
      break;
    }

    const drawnCard = drawRes.drawn[0]!;
    setUnoHand(state, 'p2', [...state.p2Hand, drawnCard]);
    state.stats.p2.cardsDrawn += 1;
    state.unoDeclared.p2 = false;
    state.unoVulnerable = null;

    if (canPlayUnoCard(drawnCard, topCard, state.activeColor, 0, null, state.rules)) {
      steps.push({
        type: 'draw',
        count: 1,
        text: `${botName} добрал карту и сразу сыграл её`,
        opponentCardCountAfter: state.p2Hand.length,
        activeColorAfter: state.activeColor,
        topCardAfter: topCard,
        deckCountAfter: state.deck.length,
        pendingDrawAfter: 0,
        opponentUnoAfter: false,
      });
      let chosenWildColor: UnoColor | undefined;
      if (drawnCard.color === 'wild') {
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
        chosenWildColor =
          (playChoice.action === 'play' ? playChoice.chosenColor : undefined) ??
          pickBestColorForHand(state.p2Hand.filter((c) => c.id !== drawnCard.id));
      }
      const res = applyPlayCards(
        state,
        'p2',
        botName,
        [drawnCard.id],
        chosenWildColor,
        state.p2Hand.length === 2 &&
          (difficulty === 'hard' ? Math.random() < 0.9 : Math.random() < 0.65),
        nextEventTs(),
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
        deckCountAfter: state.deck.length,
        pendingDrawAfter: state.pendingDraw,
        opponentUnoAfter: state.unoDeclared.p2 && state.p2Hand.length === 1,
      });
      if (res.finished) {
        return { nextTurn: 'p2', finished: true, botSteps: steps, lastEventTs: eventTs };
      }
      turn = res.nextTurn;
      continue;
    }

    state.moveCount += 1;
    const text = `${botName} взял 1 карту`;
    pushEvent(state, { by: 'p2', type: 'draw', count: 1, text, at: nextEventTs() });
    steps.push({
      type: 'draw',
      count: 1,
      text,
      opponentCardCountAfter: state.p2Hand.length,
      activeColorAfter: state.activeColor,
      topCardAfter: topCard,
      deckCountAfter: state.deck.length,
      pendingDrawAfter: 0,
      opponentUnoAfter: false,
    });
    turn = 'p1';
    break;
  }

  // Safety cap reached: hand turn back so the match never deadlocks
  if (turn === 'p2') {
    const text = `${botName} завершает серию и передаёт ход`;
    pushEvent(state, { by: 'p2', type: 'pass', text, at: nextEventTs() });
    steps.push({
      type: 'pass',
      text,
      opponentCardCountAfter: state.p2Hand.length,
      activeColorAfter: state.activeColor,
      topCardAfter: getTopCard(state),
      deckCountAfter: state.deck.length,
      pendingDrawAfter: state.pendingDraw,
      opponentUnoAfter: state.unoDeclared.p2 && state.p2Hand.length === 1,
    });
    turn = 'p1';
  }

  return { nextTurn: turn, finished: false, botSteps: steps, lastEventTs: eventTs };
}

export function applyUnoDraw(params: {
  state: InternalUnoState;
  role: GamePlayerRole;
  actorName: string;
  ts: number;
}): {
  nextTurn: GamePlayerRole;
  drawnCard: UnoCard | null;
  canPlayDrawn: boolean;
  drawnCount: number;
} {
  const { state, role, actorName, ts } = params;
  if (state.drawnCardId) {
    throw new HttpError(409, 'Вы уже добрали карту — сыграйте её или нажмите «Пас»');
  }

  const oppRole = otherGameRole(role);
  if (state.unoVulnerable === oppRole) {
    state.unoVulnerable = null;
  }

  if (state.pendingDraw > 0) {
    const drawRes = drawFromUnoDeck(state.deck, state.discardPile, state.pendingDraw);
    state.deck = drawRes.deck;
    state.discardPile = drawRes.discardPile;
    setUnoHand(state, role, [...getUnoHand(state, role), ...drawRes.drawn]);
    state.stats[role].cardsDrawn += drawRes.drawn.length;
    state.pendingDraw = 0;
    state.pendingDrawType = null;
    if (drawRes.drawn.length > 0) state.unoDeclared[role] = false;
    state.unoVulnerable = null;
    state.moveCount += 1;
    pushEvent(state, {
      by: role,
      type: 'penalty',
      count: drawRes.drawn.length,
      text: `${actorName} взял(а) штраф +${drawRes.drawn.length}`,
      at: ts,
    });
    return {
      nextTurn: oppRole,
      drawnCard: null,
      canPlayDrawn: false,
      drawnCount: drawRes.drawn.length,
    };
  }

  const drawRes = drawFromUnoDeck(state.deck, state.discardPile, 1);
  state.deck = drawRes.deck;
  state.discardPile = drawRes.discardPile;

  if (drawRes.drawn.length === 0) {
    state.moveCount += 1;
    pushEvent(state, {
      by: role,
      type: 'pass',
      text: 'Колода пуста — ход переходит дальше',
      at: ts,
    });
    return { nextTurn: oppRole, drawnCard: null, canPlayDrawn: false, drawnCount: 0 };
  }

  const drawnCard = drawRes.drawn[0]!;
  setUnoHand(state, role, [...getUnoHand(state, role), drawnCard]);
  state.stats[role].cardsDrawn += 1;
  state.unoDeclared[role] = false;
  state.unoVulnerable = null;

  const canPlayDrawn = canPlayUnoCard(
    drawnCard,
    getTopCard(state),
    state.activeColor,
    0,
    null,
    state.rules,
  );
  if (canPlayDrawn) {
    state.drawnCardId = drawnCard.id;
    return { nextTurn: role, drawnCard, canPlayDrawn: true, drawnCount: 1 };
  }

  state.moveCount += 1;
  pushEvent(state, {
    by: role,
    type: 'draw',
    count: 1,
    text: `${actorName} взял(а) 1 карту`,
    at: ts,
  });
  return { nextTurn: oppRole, drawnCard, canPlayDrawn: false, drawnCount: 1 };
}

export function applyUnoPass(params: {
  state: InternalUnoState;
  role: GamePlayerRole;
  actorName: string;
  ts: number;
}): GamePlayerRole {
  const { state, role, actorName, ts } = params;
  if (!state.drawnCardId) {
    throw new HttpError(409, 'Спасовать можно только после добора карты');
  }
  state.drawnCardId = null;
  state.moveCount += 1;
  pushEvent(state, {
    by: role,
    type: 'pass',
    text: `${actorName} взял(а) карту и спасовал(а)`,
    at: ts,
  });
  return otherGameRole(role);
}

export function applyUnoCall(params: {
  state: InternalUnoState;
  role: GamePlayerRole;
  actorName: string;
  action: 'declare' | 'catch';
  ts: number;
}): number {
  const { state, role, actorName, action, ts } = params;
  const oppRole = otherGameRole(role);

  if (action === 'declare') {
    if (getUnoHand(state, role).length !== 1) {
      throw new HttpError(409, 'Кричать «УНО!» можно только когда осталась 1 карта');
    }
    if (state.unoDeclared[role]) {
      throw new HttpError(409, '«УНО!» уже объявлено');
    }
    if (state.unoVulnerable !== role) {
      throw new HttpError(409, 'Сейчас нельзя объявить «УНО!»');
    }
    state.unoDeclared[role] = true;
    if (state.unoVulnerable === role) state.unoVulnerable = null;
    pushEvent(state, {
      by: role,
      type: 'uno',
      text: `${actorName} крикнул(а) «УНО!»`,
      at: ts,
    });
    return 0;
  }

  if (state.unoVulnerable !== oppRole || getUnoHand(state, oppRole).length !== 1) {
    throw new HttpError(409, 'Соперника сейчас нельзя поймать на «УНО!»');
  }
  const drawRes = drawFromUnoDeck(state.deck, state.discardPile, 2);
  state.deck = drawRes.deck;
  state.discardPile = drawRes.discardPile;
  setUnoHand(state, oppRole, [...getUnoHand(state, oppRole), ...drawRes.drawn]);
  state.stats[oppRole].cardsDrawn += drawRes.drawn.length;
  state.stats[role].unoCatches += 1;
  state.unoVulnerable = null;
  if (drawRes.drawn.length > 0) state.unoDeclared[oppRole] = false;
  pushEvent(state, {
    by: role,
    type: 'catch',
    count: drawRes.drawn.length,
    text: `${actorName} поймал(а) соперника на «УНО!» (+${drawRes.drawn.length})`,
    at: ts,
  });
  return drawRes.drawn.length;
}

export function maybeRunUnoBotAfterHuman(params: {
  state: InternalUnoState;
  mode: string;
  status: UnoMatchStatus;
  nextTurn: GamePlayerRole;
  winnerRole: GamePlayerRole | null;
  finishedAt: number | null;
  ts: number;
}): {
  status: UnoMatchStatus;
  nextTurn: GamePlayerRole;
  winnerRole: GamePlayerRole | null;
  updatedAt: number;
  finishedAt: number | null;
  botSteps: UnoBotStep[];
  botReplayStart: UnoBotReplayStart | null;
} {
  let { status, nextTurn, winnerRole, finishedAt } = params;
  let updatedAt = params.ts;
  let botSteps: UnoBotStep[] = [];
  let botReplayStart: UnoBotReplayStart | null = null;
  if (status === 'playing' && params.mode !== 'pvp' && nextTurn === 'p2') {
    botReplayStart = {
      myHand: [...params.state.p1Hand],
      previousTopCards: params.state.discardPile.slice(
        Math.max(0, params.state.discardPile.length - 1 - UNO_PREVIOUS_TOP_LIMIT),
        params.state.discardPile.length - 1,
      ),
      topCard: getTopCard(params.state),
      activeColor: params.state.activeColor,
      deckCount: params.state.deck.length,
      pendingDraw: params.state.pendingDraw,
      opponentCardCount: params.state.p2Hand.length,
      opponentUnoDeclared: params.state.unoDeclared.p2 && params.state.p2Hand.length === 1,
    };
    const botRes = executeUnoBotTurns(
      params.state,
      params.mode as Exclude<UnoMode, 'pvp'>,
      params.ts,
    );
    botSteps = botRes.botSteps;
    nextTurn = botRes.nextTurn;
    updatedAt = botRes.lastEventTs;
    if (botRes.finished) {
      status = 'finished';
      winnerRole = 'p2';
      finishedAt = updatedAt;
    }
  }
  return { status, nextTurn, winnerRole, updatedAt, finishedAt, botSteps, botReplayStart };
}
