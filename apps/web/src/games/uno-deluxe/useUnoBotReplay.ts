import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type MutableRefObject,
  type SetStateAction,
} from 'react';
import type { UnoBotReplayStart, UnoMatchStateDto } from '@budget/shared';
import { triggerHaptic } from '../../lib/haptics';
import { DELUXE_COLORS } from './UnoDeluxeCard';
import type { DeluxeEffectOrigin, UnoDeluxeEffectsHandle } from './UnoDeluxeEffectsCanvas';
import type { FlightItem } from './UnoDeluxeFlightLayer';
import { playDeluxeSound } from './sound';
import type { useUnoTimers } from './useUnoTimers';
import {
  getSpecialCallout,
  rectToFlightBox,
  scaleBotDelay,
  type ActionCallout,
  type BotReplayState,
  type BotSpeed,
  type OptimisticFlight,
} from './utils';

type UnoDeckSnapshot = { matchId: string; deckCount: number; moveCount: number } | null;
type UnoBotReplayTimerApi = Pick<
  ReturnType<typeof useUnoTimers>,
  'setNamedTimeout' | 'clearNamedTimeout' | 'clearNamedRaf' | 'clearAll'
>;

interface UseUnoBotReplayOptions {
  match: UnoMatchStateDto | null;
  matchRef: MutableRefObject<UnoMatchStateDto | null>;
  isTableActive: boolean;
  timers: UnoBotReplayTimerApi;
  botSpeed: BotSpeed;
  botSpeedRef: MutableRefObject<BotSpeed>;
  soundEnabledRef: MutableRefObject<boolean>;
  setFlights: Dispatch<SetStateAction<FlightItem[]>>;
  setOptimisticFlight: Dispatch<SetStateAction<OptimisticFlight | null>>;
  setActionCallout: Dispatch<SetStateAction<ActionCallout | null>>;
  setIsShaking: Dispatch<SetStateAction<boolean>>;
  setIsDeckShuffling: Dispatch<SetStateAction<boolean>>;
  setTableNotice: Dispatch<SetStateAction<string | null>>;
  setFlyOrigin: Dispatch<SetStateAction<'player' | 'opponent'>>;
  setOrbitClockwise: Dispatch<SetStateAction<boolean>>;
  fxRef: MutableRefObject<UnoDeluxeEffectsHandle | null>;
  getDiscardOrigin: () => DeluxeEffectOrigin | undefined;
  triggerCallout: (label: string, tone: ActionCallout['tone']) => void;
  triggerShake: () => void;
  launchDrawCascade: (dir: 'player' | 'opponent', count?: number) => void;
  enqueueFlights: (items: FlightItem[]) => void;
  opponentFanRef: MutableRefObject<HTMLDivElement | null>;
  discardSlotRef: MutableRefObject<HTMLDivElement | null>;
  fliedTopCardIdsRef: MutableRefObject<Set<string>>;
}

export function useUnoBotReplay({
  match,
  matchRef,
  isTableActive,
  timers,
  botSpeed,
  botSpeedRef,
  soundEnabledRef,
  setFlights,
  setOptimisticFlight,
  setActionCallout,
  setIsShaking,
  setIsDeckShuffling,
  setTableNotice,
  setFlyOrigin,
  setOrbitClockwise,
  fxRef,
  getDiscardOrigin,
  triggerCallout,
  triggerShake,
  launchDrawCascade,
  enqueueFlights,
  opponentFanRef,
  discardSlotRef,
  fliedTopCardIdsRef,
}: UseUnoBotReplayOptions) {
  const [botReplay, setBotReplay] = useState<BotReplayState | null>(null);
  const [isBotTransitioning, setIsBotTransitioning] = useState(false);
  const botReplayActiveRef = useRef(false);
  botReplayActiveRef.current = Boolean(botReplay || isBotTransitioning);
  const pendingBotReplayStartRef = useRef<UnoBotReplayStart | null>(null);
  const suppressBotDeckEffectsRef = useRef(false);
  const prevDeckRef = useRef<UnoDeckSnapshot>(null);
  const [botStepLandedIdx, setBotStepLandedIdx] = useState(-1);

  const scheduleBotReplay = useCallback(
    (
      nextReplay: BotReplayState,
      delayMs = 380,
      minimumDelayMs = 0,
      finalMatch?: UnoMatchStateDto,
    ) => {
      if (document.visibilityState === 'hidden') {
        pendingBotReplayStartRef.current = null;
        suppressBotDeckEffectsRef.current = false;
        timers.clearNamedTimeout('callout');
        timers.clearNamedTimeout('deckShuffle');
        timers.clearNamedRaf('shake');
        timers.clearNamedRaf('deckShuffle');
        setIsBotTransitioning(false);
        setBotReplay(null);
        setFlights([]);
        setOptimisticFlight(null);
        setActionCallout(null);
        setIsShaking(false);
        setIsDeckShuffling(false);
        const settledMatch = finalMatch ?? matchRef.current;
        if (settledMatch) {
          prevDeckRef.current = {
            matchId: settledMatch.id,
            deckCount: settledMatch.deckCount,
            moveCount: settledMatch.moveCount,
          };
        }
        return;
      }

      pendingBotReplayStartRef.current = nextReplay.stateBeforeBot;
      suppressBotDeckEffectsRef.current = true;
      setIsBotTransitioning(true);
      timers.setNamedTimeout(
        'botStart',
        () => {
          pendingBotReplayStartRef.current = null;
          setIsBotTransitioning(false);
          setBotReplay(nextReplay);
        },
        Math.max(scaleBotDelay(delayMs, botSpeed), minimumDelayMs),
      );
    },
    [
      matchRef,
      setActionCallout,
      setFlights,
      setIsBotTransitioning,
      setIsDeckShuffling,
      setIsShaking,
      setOptimisticFlight,
      timers,
      botSpeed,
    ],
  );

  const skipBotReplay = useCallback(() => {
    timers.clearNamedTimeout('botStart');
    timers.clearNamedTimeout('callout');
    timers.clearNamedTimeout('deckShuffle');
    timers.clearNamedRaf('shake');
    timers.clearNamedRaf('deckShuffle');
    pendingBotReplayStartRef.current = null;
    suppressBotDeckEffectsRef.current = false;
    setBotReplay(null);
    setIsBotTransitioning(false);
    setFlights([]);
    setOptimisticFlight(null);
    setActionCallout(null);
    setIsShaking(false);
    setIsDeckShuffling(false);
    if (match) {
      prevDeckRef.current = {
        matchId: match.id,
        deckCount: match.deckCount,
        moveCount: match.moveCount,
      };
    }
  }, [
    timers,
    match,
    setActionCallout,
    setFlights,
    setIsDeckShuffling,
    setIsShaking,
    setOptimisticFlight,
  ]);

  useEffect(() => {
    if (!isTableActive) return;
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden' && botReplayActiveRef.current) {
        skipBotReplay();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [isTableActive, skipBotReplay]);

  // Step-by-step choreography for bot steps; sound and speed toggles must not restart a step.
  useEffect(() => {
    if (!botReplay) {
      setBotStepLandedIdx(-1);
      if (!botReplayActiveRef.current && suppressBotDeckEffectsRef.current) {
        suppressBotDeckEffectsRef.current = false;
        const finalMatch = matchRef.current;
        if (finalMatch) {
          prevDeckRef.current = {
            matchId: finalMatch.id,
            deckCount: finalMatch.deckCount,
            moveCount: finalMatch.moveCount,
          };
        }
      }
      return;
    }

    const stepIdx = botReplay.currentIndex;
    const step = botReplay.steps[stepIdx];
    if (!step) {
      setBotReplay(null);
      return;
    }

    setFlyOrigin('opponent');
    setTableNotice(step.text);

    const colorHex = DELUXE_COLORS[step.activeColorAfter].top;
    const fireImpact = () => {
      setBotStepLandedIdx(stepIdx);
      const origin = getDiscardOrigin();
      const callout = getSpecialCallout(step.card, step.activeColorAfter);
      if (callout) triggerCallout(callout.label, callout.tone);

      if (step.card?.value === 'reverse') setOrbitClockwise((clockwise) => !clockwise);
      if (step.card && (step.card.value === 'draw2' || step.card.value === 'wild4')) {
        fxRef.current?.emit('shockwave', colorHex, origin);
        playDeluxeSound('penalty', soundEnabledRef.current);
        triggerShake();
      } else if (step.card && step.card.color === 'wild') {
        fxRef.current?.emit('wild', colorHex, origin);
        playDeluxeSound('wild', soundEnabledRef.current);
      } else if (step.card && (step.card.value === 'skip' || step.card.value === 'reverse')) {
        fxRef.current?.emit('play', colorHex, origin);
        playDeluxeSound('action', soundEnabledRef.current);
      } else {
        fxRef.current?.emit('play', colorHex, origin);
        playDeluxeSound('play', soundEnabledRef.current);
      }

      if (step.humanPenaltyCount && step.humanPenaltyCount > 0) {
        launchDrawCascade('player', step.humanPenaltyCount);
      }
    };

    const botPlayedCards =
      step.type === 'play'
        ? step.cards && step.cards.length > 0
          ? step.cards
          : step.card
            ? [step.card]
            : []
        : [];

    if (step.type === 'play' && botPlayedCards.length > 0) {
      const opponentRect = opponentFanRef.current?.getBoundingClientRect();
      const discardRect = discardSlotRef.current?.getBoundingClientRect();
      if (opponentRect && discardRect) {
        fliedTopCardIdsRef.current.add(step.topCardAfter.id);
        const flightItems: FlightItem[] = botPlayedCards.map((card, index) => {
          const isLast = index === botPlayedCards.length - 1;
          const spreadX = (index - (botPlayedCards.length - 1) / 2) * 16;
          return {
            id: `bot-play-${stepIdx}-${card.id}-${Date.now()}-${index}`,
            kind: 'card',
            card: isLast ? step.topCardAfter : card,
            activeWildColor: card.color === 'wild' ? step.activeColorAfter : undefined,
            from: {
              cx: opponentRect.left + opponentRect.width / 2 + spreadX,
              cy: opponentRect.top + opponentRect.height * 0.55,
              width: 58,
              height: 86,
              rotate: (index - (botPlayedCards.length - 1) / 2) * 7 + (Math.random() - 0.5) * 8,
            },
            to: rectToFlightBox(discardRect, isLast ? 0 : (index - 0.5) * 5),
            durationMs: botSpeedRef.current === 2 ? 170 : 300,
            delayMs: index * (botSpeedRef.current === 2 ? 40 : 75),
            arcY: 18,
            onLand: isLast
              ? fireImpact
              : () => {
                  playDeluxeSound('play', soundEnabledRef.current);
                },
          };
        });
        enqueueFlights(flightItems);
      } else {
        fireImpact();
      }
    } else if (step.type === 'uno') {
      setBotStepLandedIdx(stepIdx);
      fxRef.current?.emit('uno', '#f59e0b', getDiscardOrigin());
      triggerCallout('УНО!', 'amber');
      playDeluxeSound('uno', soundEnabledRef.current);
    } else if (step.type === 'catch') {
      setBotStepLandedIdx(stepIdx);
      fxRef.current?.emit('shockwave', '#ef4444', getDiscardOrigin());
      triggerCallout('Вас поймали! +2', 'red');
      triggerShake();
      triggerHaptic(26);
      launchDrawCascade('player', step.count ?? 2);
      playDeluxeSound('penalty', soundEnabledRef.current);
    } else if (step.type === 'penalty') {
      setBotStepLandedIdx(stepIdx);
      const taken = step.count ?? 2;
      triggerCallout(`Бот взял +${taken}`, 'amber');
      launchDrawCascade('opponent', taken);
      playDeluxeSound('draw', soundEnabledRef.current);
    } else if (step.type === 'draw') {
      setBotStepLandedIdx(stepIdx);
      const previousStep = stepIdx > 0 ? botReplay.steps[stepIdx - 1] : null;
      const drawDelta = previousStep
        ? Math.max(1, step.opponentCardCountAfter - previousStep.opponentCardCountAfter)
        : 1;
      launchDrawCascade('opponent', drawDelta);
      playDeluxeSound('draw', soundEnabledRef.current);
    } else {
      setBotStepLandedIdx(stepIdx);
    }

    const comboExtraMs = botPlayedCards.length > 1 ? (botPlayedCards.length - 1) * 90 : 0;
    const baseDelay =
      step.type === 'uno' || step.type === 'catch' || step.type === 'penalty'
        ? 920
        : 800 + comboExtraMs;
    const timer = window.setTimeout(
      () => {
        setBotReplay((current) => {
          if (!current) return null;
          if (current.currentIndex + 1 >= current.steps.length) return null;
          return { ...current, currentIndex: current.currentIndex + 1 };
        });
      },
      scaleBotDelay(baseDelay, botSpeedRef.current),
    );

    return () => window.clearTimeout(timer);
  }, [
    botReplay,
    botSpeedRef,
    discardSlotRef,
    enqueueFlights,
    fliedTopCardIdsRef,
    fxRef,
    getDiscardOrigin,
    launchDrawCascade,
    matchRef,
    opponentFanRef,
    setFlyOrigin,
    setOrbitClockwise,
    setTableNotice,
    soundEnabledRef,
    triggerCallout,
    triggerShake,
  ]);

  return {
    botReplay,
    setBotReplay,
    isBotTransitioning,
    setIsBotTransitioning,
    pendingBotReplayStartRef,
    suppressBotDeckEffectsRef,
    prevDeckRef,
    botStepLandedIdx,
    setBotStepLandedIdx,
    scheduleBotReplay,
    skipBotReplay,
  };
}
