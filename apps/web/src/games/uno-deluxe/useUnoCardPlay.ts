import { useCallback, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import {
  canPlayUnoCombo,
  formatUnoComboLabel,
  type UnoCard,
  type UnoColor,
  type UnoMatchStateDto,
} from '@budget/shared';
import { triggerHaptic } from '../../lib/haptics';
import { DELUXE_COLORS } from './UnoDeluxeCard';
import type { UnoDeluxeEffectsHandle, DeluxeEffectOrigin } from './UnoDeluxeEffectsCanvas';
import type { FlightItem } from './UnoDeluxeFlightLayer';
import { playDeluxeSound } from './sound';
import type { usePlayUnoDeluxeCardsMutation } from './hooks';
import type { useUnoBotReplay } from './useUnoBotReplay';
import {
  getSpecialCallout,
  rectToFlightBox,
  resolveSmartComboStart,
  type BotReplayState,
  type OptimisticFlight,
} from './utils';

interface UseUnoCardPlayOptions {
  matchId: string | null;
  match: UnoMatchStateDto | null;
  activeMatchIdRef: MutableRefObject<string | null>;
  selectedCardIds: string[];
  setSelectedCardIds: Dispatch<SetStateAction<string[]>>;
  preArmedUno: boolean;
  setPreArmedUno: Dispatch<SetStateAction<boolean>>;
  botReplay: BotReplayState | null;
  isBotTransitioning: boolean;
  playMut: ReturnType<typeof usePlayUnoDeluxeCardsMutation>;
  displayedHand: UnoCard[];
  soundEnabled: boolean;
  soundEnabledRef: MutableRefObject<boolean>;
  setActionError: Dispatch<SetStateAction<string | null>>;
  setWildPickerCardIds: Dispatch<SetStateAction<string[] | null>>;
  wildPickerOriginRef: MutableRefObject<DOMRect | null>;
  setFlyOrigin: Dispatch<SetStateAction<'player' | 'opponent'>>;
  setOptimisticFlight: Dispatch<SetStateAction<OptimisticFlight | null>>;
  setFlights: Dispatch<SetStateAction<FlightItem[]>>;
  setTableNotice: Dispatch<SetStateAction<string | null>>;
  setOrbitClockwise: Dispatch<SetStateAction<boolean>>;
  fxRef: MutableRefObject<UnoDeluxeEffectsHandle | null>;
  fliedTopCardIdsRef: MutableRefObject<Set<string>>;
  cardButtonRefs: MutableRefObject<Map<string, HTMLButtonElement>>;
  discardSlotRef: MutableRefObject<HTMLDivElement | null>;
  suppressNextClickRef: MutableRefObject<boolean>;
  getDiscardOrigin: () => DeluxeEffectOrigin | undefined;
  triggerCallout: (label: string, tone: 'red' | 'blue' | 'green' | 'yellow' | 'amber') => void;
  triggerShake: () => void;
  enqueueFlights: (items: FlightItem[]) => void;
  scheduleBotReplay: ReturnType<typeof useUnoBotReplay>['scheduleBotReplay'];
}

export function useUnoCardPlay(options: UseUnoCardPlayOptions) {
  const {
    matchId,
    match,
    activeMatchIdRef,
    selectedCardIds,
    setSelectedCardIds,
    preArmedUno,
    setPreArmedUno,
    botReplay,
    isBotTransitioning,
    playMut,
    displayedHand,
    soundEnabled,
    soundEnabledRef,
    setActionError,
    setWildPickerCardIds,
    wildPickerOriginRef,
    setFlyOrigin,
    setOptimisticFlight,
    setFlights,
    setTableNotice,
    setOrbitClockwise,
    fxRef,
    fliedTopCardIdsRef,
    cardButtonRefs,
    discardSlotRef,
    suppressNextClickRef,
    getDiscardOrigin,
    triggerCallout,
    triggerShake,
    enqueueFlights,
    scheduleBotReplay,
  } = options;

  // Play selected card(s) with real FLIP flight from exact hand/finger position to discard pile
  const executePlay = useCallback(
    async (cardIds: string[], chosenColor?: UnoColor, swipeOriginRect?: DOMRect) => {
      if (!match || !matchId || cardIds.length === 0) return;
      const actionMatchId = matchId;
      const cardsToPlay = cardIds
        .map((id) => match.myHand.find((card) => card.id === id))
        .filter((card): card is UnoCard => Boolean(card));
      if (cardsToPlay.length !== cardIds.length) return;

      const tailCard = cardsToPlay[cardsToPlay.length - 1]!;
      const resolvedColor: UnoColor =
        tailCard.color === 'wild' ? (chosenColor ?? 'red') : tailCard.color;
      const colorHex = DELUXE_COLORS[resolvedColor].top;
      const prevTop = match.topCard;
      const handAfterMyPlay = match.myHand.filter((card) => !cardIds.includes(card.id));
      const willRemainOne = handAfterMyPlay.length === 1;
      const shouldCallUno = willRemainOne && preArmedUno;

      // Capture exact viewport rects before the played cards leave the hand.
      const discardRect = discardSlotRef.current?.getBoundingClientRect() ?? null;
      const toBox = discardRect ? rectToFlightBox(discardRect, 0) : null;
      const cardFromBoxes = cardsToPlay.map((card, index) => {
        const isTail = index === cardsToPlay.length - 1;
        const rect =
          isTail && swipeOriginRect
            ? swipeOriginRect
            : (cardButtonRefs.current.get(card.id)?.getBoundingClientRect() ?? null);
        return rect ? rectToFlightBox(rect, 0) : null;
      });

      setActionError(null);
      setWildPickerCardIds(null);
      setFlyOrigin('player');

      const hasFlipFlight = Boolean(toBox && cardFromBoxes.some(Boolean));
      const playerFlightMinimumDelay = hasFlipFlight ? 265 + (cardsToPlay.length - 1) * 75 + 50 : 0;
      let flightDone = !hasFlipFlight;
      let serverAccepted = false;
      let landingEffectsFired = false;
      let playerFlightIds: string[] = [];
      const isCurrentAction = () => activeMatchIdRef.current === actionMatchId;

      const fireLandingEffects = () => {
        if (!serverAccepted || !isCurrentAction() || landingEffectsFired) return;
        landingEffectsFired = true;
        const origin = getDiscardOrigin();
        const callout = getSpecialCallout(tailCard, resolvedColor);
        if (shouldCallUno) {
          fxRef.current?.emit('uno', '#f59e0b', origin);
          triggerCallout('УНО!', 'amber');
          playDeluxeSound('uno', soundEnabledRef.current);
          triggerHaptic(22);
        } else if (callout) {
          triggerCallout(callout.label, callout.tone);
        }
        if (tailCard.value === 'reverse') setOrbitClockwise((clockwise) => !clockwise);

        if (tailCard.value === 'draw2' || tailCard.value === 'wild4') {
          fxRef.current?.emit('shockwave', colorHex, origin);
          if (!shouldCallUno) playDeluxeSound('penalty', soundEnabledRef.current);
          triggerShake();
          triggerHaptic(22);
        } else if (tailCard.color === 'wild') {
          fxRef.current?.emit('wild', colorHex, origin);
          if (!shouldCallUno) playDeluxeSound('wild', soundEnabledRef.current);
          triggerHaptic(14);
        } else if (tailCard.value === 'skip' || tailCard.value === 'reverse') {
          fxRef.current?.emit('play', colorHex, origin);
          if (!shouldCallUno) playDeluxeSound('action', soundEnabledRef.current);
          triggerHaptic(14);
        } else if (!shouldCallUno) {
          fxRef.current?.emit('play', colorHex, origin);
          playDeluxeSound('play', soundEnabledRef.current);
          triggerHaptic(10);
        }
      };

      setOptimisticFlight({
        cardIds,
        card: tailCard,
        color: resolvedColor,
        landed: !hasFlipFlight,
        previousTopCard: prevTop,
      });

      if (hasFlipFlight && toBox) {
        fliedTopCardIdsRef.current.add(tailCard.id);
        const flightItems: FlightItem[] = [];
        cardsToPlay.forEach((card, index) => {
          const fromBox = cardFromBoxes[index] ?? {
            cx: window.innerWidth / 2,
            cy: window.innerHeight - 100,
            width: 78,
            height: 115,
            rotate: 0,
          };
          const isLast = index === cardsToPlay.length - 1;
          flightItems.push({
            id: `player-play-${card.id}-${Date.now()}-${index}`,
            kind: 'card',
            card,
            activeWildColor: resolvedColor,
            from: fromBox,
            to: {
              ...toBox,
              rotate: isLast ? 0 : index % 2 === 0 ? -6 : 6,
            },
            durationMs: 265,
            delayMs: index * 75,
            arcY: -30,
            onLand: isLast
              ? () => {
                  flightDone = true;
                  fireLandingEffects();
                  if (!isCurrentAction()) return;
                  if (serverAccepted) {
                    setOptimisticFlight(null);
                  } else {
                    setOptimisticFlight((current) =>
                      current && current.card.id === tailCard.id
                        ? { ...current, landed: true }
                        : current,
                    );
                  }
                }
              : () => {
                  if (serverAccepted && isCurrentAction()) {
                    playDeluxeSound('play', soundEnabledRef.current);
                  }
                },
          });
        });
        playerFlightIds = flightItems.map((flight) => flight.id);
        enqueueFlights(flightItems);
      }

      try {
        const result = await playMut.mutateAsync({
          matchId: actionMatchId,
          cardIds,
          chosenColor,
          callUno: shouldCallUno,
        });
        if (!isCurrentAction()) return;

        serverAccepted = true;
        setSelectedCardIds([]);
        setPreArmedUno(false);
        if (flightDone) {
          setOptimisticFlight(null);
          fireLandingEffects();
        }

        if (shouldCallUno) {
          setTableNotice('Вы крикнули «УНО!» — осталась 1 карта');
        } else if (willRemainOne && result.match.canDeclareUno) {
          setTableNotice('Осталась 1 карта — жмите «УНО!»');
        } else if (cardsToPlay.length > 1) {
          setTableNotice(`Комбо: ${formatUnoComboLabel(cardsToPlay, chosenColor)}`);
        }

        if (result.botSteps.length > 0 && result.botReplayStart) {
          scheduleBotReplay(
            {
              steps: result.botSteps,
              currentIndex: 0,
              stateBeforeBot: result.botReplayStart,
            },
            380,
            playerFlightMinimumDelay,
            result.match,
          );
        }
      } catch (err) {
        if (!isCurrentAction()) return;
        setOptimisticFlight(null);
        if (playerFlightIds.length > 0) {
          const cancelledFlightIds = new Set(playerFlightIds);
          setFlights((current) => current.filter((flight) => !cancelledFlightIds.has(flight.id)));
        }
        fliedTopCardIdsRef.current.delete(tailCard.id);
        setActionError(err instanceof Error ? err.message : 'Не удалось сделать ход');
        triggerHaptic(30);
      }
    },
    [
      match,
      matchId,
      playMut,
      preArmedUno,
      enqueueFlights,
      getDiscardOrigin,
      scheduleBotReplay,
      triggerCallout,
      triggerShake,
      activeMatchIdRef,
      cardButtonRefs,
      discardSlotRef,
      fliedTopCardIdsRef,
      fxRef,
      setActionError,
      setFlights,
      setFlyOrigin,
      setOptimisticFlight,
      setOrbitClockwise,
      setPreArmedUno,
      setSelectedCardIds,
      setTableNotice,
      setWildPickerCardIds,
      soundEnabledRef,
    ],
  );

  const triggerPlaySelection = useCallback(
    (cardIds: string[], swipeOriginRect?: DOMRect) => {
      if (!match || cardIds.length === 0) return;
      const cards = cardIds
        .map((id) => match.myHand.find((c) => c.id === id))
        .filter((c): c is UnoCard => Boolean(c));
      if (cards.length !== cardIds.length) return;

      const tail = cards[cards.length - 1]!;
      if (tail.color === 'wild') {
        wildPickerOriginRef.current = swipeOriginRect ?? null;
        setWildPickerCardIds(cardIds);
        triggerHaptic(10);
        return;
      }
      void executePlay(cardIds, undefined, swipeOriginRect);
    },
    [executePlay, match, setWildPickerCardIds, wildPickerOriginRef],
  );

  const handleCardTap = (card: UnoCard) => {
    if (suppressNextClickRef.current) {
      suppressNextClickRef.current = false;
      return;
    }
    if (
      !match ||
      !match.isMyTurn ||
      match.status !== 'playing' ||
      botReplay ||
      isBotTransitioning ||
      playMut.isPending
    ) {
      return;
    }
    // While a drawn card decision is open, only that card can be played
    if (match.drawnCardId) {
      if (card.id === match.drawnCardId) {
        triggerPlaySelection([card.id]);
      }
      return;
    }

    const playableSet = new Set(match.playableCardIds);

    // If card is already selected:
    if (selectedCardIds.includes(card.id)) {
      if (selectedCardIds.length === 1) {
        // 2nd tap on the same selected card -> instant play!
        triggerPlaySelection(selectedCardIds);
        return;
      }
      // In a multi-card combo: tapping the last card plays the combo, tapping earlier removes it
      if (selectedCardIds[selectedCardIds.length - 1] === card.id) {
        triggerPlaySelection(selectedCardIds);
      } else {
        const nextIds = selectedCardIds.filter((id) => id !== card.id);
        const nextCards = nextIds
          .map((id) => match.myHand.find((c) => c.id === id))
          .filter((c): c is UnoCard => Boolean(c));
        if (
          nextCards.length > 0 &&
          canPlayUnoCombo(
            nextCards,
            match.topCard,
            match.activeColor,
            match.pendingDraw,
            match.pendingDrawType,
            match.rules,
          )
        ) {
          setSelectedCardIds(nextIds);
          playDeluxeSound('select', soundEnabled);
        } else {
          setSelectedCardIds([]);
        }
      }
      return;
    }

    // Try adding to existing combo if same value & valid combo
    if (selectedCardIds.length > 0 && match.pendingDraw === 0) {
      const candidateIds = [...selectedCardIds, card.id];
      const candidateCards = candidateIds
        .map((id) => match.myHand.find((c) => c.id === id))
        .filter((c): c is UnoCard => Boolean(c));
      if (
        candidateCards.length === candidateIds.length &&
        canPlayUnoCombo(
          candidateCards,
          match.topCard,
          match.activeColor,
          match.pendingDraw,
          match.pendingDrawType,
          match.rules,
        )
      ) {
        setSelectedCardIds(candidateIds);
        playDeluxeSound('select', soundEnabled);
        triggerHaptic(8);
        return;
      }
    }

    // Otherwise start fresh selection if playable (or auto-pair with a matching playable starter)
    if (playableSet.has(card.id)) {
      setSelectedCardIds([card.id]);
      playDeluxeSound('select', soundEnabled);
      triggerHaptic(8);
    } else {
      const smartPair = resolveSmartComboStart(card, displayedHand, {
        topCard: match.topCard,
        activeColor: match.activeColor,
        pendingDraw: match.pendingDraw,
        pendingDrawType: match.pendingDrawType,
        rules: match.rules,
      });
      if (smartPair) {
        setSelectedCardIds(smartPair);
        playDeluxeSound('select', soundEnabled);
        triggerHaptic(8);
      } else {
        triggerHaptic(4);
      }
    }
  };

  return { executePlay, triggerPlaySelection, handleCardTap };
}
