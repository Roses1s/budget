import { useEffect, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import type { UnoEventEntry, UnoMatchStateDto } from '@budget/shared';
import { triggerHaptic } from '../../lib/haptics';
import { playDeluxeSound } from './sound';
import { DELUXE_COLORS } from './UnoDeluxeCard';
import type { DeluxeEffectOrigin, UnoDeluxeEffectsHandle } from './UnoDeluxeEffectsCanvas';
import { getSpecialCallout, type ActionCallout, type BotReplayState } from './utils';
import type { useUnoTimers } from './useUnoTimers';

type UnoSeenEvents = { matchId: string; keys: string[]; status: string } | null;
type UnoDeckSnapshot = { matchId: string; deckCount: number; moveCount: number } | null;
type UnoMatchStatusSnapshot = { id: string; status: string } | null;
type UnoVisibleBubble = { by: 'me' | 'opponent'; text: string; key: number } | null;
type UnoTimers = ReturnType<typeof useUnoTimers>;

interface UnoMatchEffectsOptions {
  tableNotice: string | null;
  setTableNotice: Dispatch<SetStateAction<string | null>>;
  match: UnoMatchStateDto | null;
  prevDeckRef: MutableRefObject<UnoDeckSnapshot>;
  suppressBotDeckEffectsRef: MutableRefObject<boolean>;
  botReplay: BotReplayState | null;
  isBotTransitioning: boolean;
  setIsDeckShuffling: Dispatch<SetStateAction<boolean>>;
  soundEnabledRef: MutableRefObject<boolean>;
  timers: UnoTimers;
  lastReactionAtRef: MutableRefObject<number>;
  setVisibleBubble: Dispatch<SetStateAction<UnoVisibleBubble>>;
  lastSeenEventsRef: MutableRefObject<UnoSeenEvents>;
  setFlyOrigin: Dispatch<SetStateAction<'player' | 'opponent'>>;
  setOrbitClockwise: Dispatch<SetStateAction<boolean>>;
  fxRef: MutableRefObject<UnoDeluxeEffectsHandle | null>;
  getDiscardOrigin: () => DeluxeEffectOrigin | undefined;
  triggerCallout: (label: string, tone: ActionCallout['tone']) => void;
  triggerShake: () => void;
  launchDrawCascade: (dir: 'player' | 'opponent', count?: number) => void;
  prevMatchStatusRef: MutableRefObject<UnoMatchStatusSnapshot>;
  pendingAutoSummaryMatchRef: MutableRefObject<string | null>;
  setShowSummary: Dispatch<SetStateAction<boolean>>;
}

export function useUnoMatchEffects({
  tableNotice,
  setTableNotice,
  match,
  prevDeckRef,
  suppressBotDeckEffectsRef,
  botReplay,
  isBotTransitioning,
  setIsDeckShuffling,
  soundEnabledRef,
  timers,
  lastReactionAtRef,
  setVisibleBubble,
  lastSeenEventsRef,
  setFlyOrigin,
  setOrbitClockwise,
  fxRef,
  getDiscardOrigin,
  triggerCallout,
  triggerShake,
  launchDrawCascade,
  prevMatchStatusRef,
  pendingAutoSummaryMatchRef,
  setShowSummary,
}: UnoMatchEffectsOptions) {
  // Auto-dismiss short notice after 3.2s
  useEffect(() => {
    if (!tableNotice) return;
    const t = window.setTimeout(() => setTableNotice(null), 3200);
    return () => window.clearTimeout(t);
  }, [tableNotice, setTableNotice]);

  // Detect automatic discard-to-deck reshuffle, but never reveal it before a bot replay.
  useEffect(() => {
    if (!match) return;
    const next = { matchId: match.id, deckCount: match.deckCount, moveCount: match.moveCount };
    const prev = prevDeckRef.current;
    if (!prev || prev.matchId !== match.id) {
      prevDeckRef.current = next;
      return;
    }
    if (suppressBotDeckEffectsRef.current || botReplay || isBotTransitioning) {
      prevDeckRef.current = next;
      return;
    }
    if (match.moveCount > prev.moveCount && match.deckCount - prev.deckCount >= 5) {
      setTableNotice('Колода перетасована');
      playDeluxeSound('shuffle', soundEnabledRef.current);
      timers.clearNamedTimeout('deckShuffle');
      setIsDeckShuffling(false);
      timers.setNamedRaf('deckShuffle', () => {
        setIsDeckShuffling(true);
        timers.setNamedTimeout('deckShuffle', () => setIsDeckShuffling(false), 480);
      });
    }
    prevDeckRef.current = next;
  }, [
    match,
    botReplay,
    isBotTransitioning,
    timers,
    prevDeckRef,
    setIsDeckShuffling,
    setTableNotice,
    soundEnabledRef,
    suppressBotDeckEffectsRef,
  ]);

  // Show speech bubble when a new reaction arrives (background refetches never cancel dismissal).
  useEffect(() => {
    const reaction = match?.lastReaction;
    if (!reaction || reaction.at === lastReactionAtRef.current) return;
    lastReactionAtRef.current = reaction.at;
    // Only pop bubble if the reaction is fresh (< 25 seconds old).
    if (Date.now() - reaction.at < 25_000) {
      setVisibleBubble({ by: reaction.by, text: reaction.text, key: reaction.at });
      timers.setNamedTimeout(
        'reactionBubble',
        () => {
          setVisibleBubble((prev) => (prev && prev.key === reaction.at ? null : prev));
        },
        3600,
      );
    }
  }, [match?.lastReaction, timers, lastReactionAtRef, setVisibleBubble]);

  // Process every unseen PvP event (including UNO/catch, which do not increment moveCount).
  useEffect(() => {
    if (!match) return;
    const events = match.recentEvents;
    const keyOf = (event: UnoEventEntry) => `${event.at}|${event.by}|${event.type}|${event.text}`;
    const currentKeys = events.map(keyOf);

    const playOpponentEvent = (event: UnoEventEntry) => {
      setFlyOrigin('opponent');
      setTableNotice(event.text);
      const eventColor =
        event.chosenColor ??
        (event.card?.color && event.card.color !== 'wild' ? event.card.color : match.activeColor);
      const colorHex = DELUXE_COLORS[eventColor].top;
      const origin = getDiscardOrigin();

      if (event.card?.value === 'reverse') setOrbitClockwise((clockwise) => !clockwise);
      const callout = getSpecialCallout(event.card, eventColor);
      if (callout) triggerCallout(callout.label, callout.tone);

      if (event.card && (event.card.value === 'draw2' || event.card.value === 'wild4')) {
        fxRef.current?.emit('shockwave', colorHex, origin);
        playDeluxeSound('penalty', soundEnabledRef.current);
        triggerShake();
      } else if (event.card?.color === 'wild') {
        fxRef.current?.emit('wild', colorHex, origin);
        playDeluxeSound('wild', soundEnabledRef.current);
      } else if (event.type === 'play') {
        fxRef.current?.emit('play', colorHex, origin);
        playDeluxeSound('play', soundEnabledRef.current);
      } else if (event.type === 'uno') {
        fxRef.current?.emit('uno', '#f59e0b', origin);
        triggerCallout('УНО!', 'amber');
        playDeluxeSound('uno', soundEnabledRef.current);
      } else if (event.type === 'catch') {
        fxRef.current?.emit('shockwave', '#ef4444', origin);
        triggerCallout('Вас поймали! +2', 'red');
        triggerShake();
        triggerHaptic(26);
        launchDrawCascade('player', event.count ?? 2);
        playDeluxeSound('penalty', soundEnabledRef.current);
      } else if (event.type === 'draw') {
        launchDrawCascade('opponent', event.count ?? 1);
        playDeluxeSound('draw', soundEnabledRef.current);
      } else if (event.type === 'penalty') {
        launchDrawCascade('opponent', event.count ?? 1);
        playDeluxeSound('draw', soundEnabledRef.current);
      }
    };

    const previous = lastSeenEventsRef.current;
    if (!previous || previous.matchId !== match.id) {
      lastSeenEventsRef.current = {
        matchId: match.id,
        keys: currentKeys.slice(-24),
        status: match.status,
      };
      // Reopening an active table may replay only its latest opponent event; finished tables stay quiet.
      const latestEvent = events[events.length - 1];
      if (match.mode === 'pvp' && match.status === 'playing' && latestEvent?.by === 'opponent') {
        playOpponentEvent(latestEvent);
      }
      return;
    }

    const previousKeys = new Set(previous.keys);
    const unseenEvents = events.filter((event) => !previousKeys.has(keyOf(event)));
    lastSeenEventsRef.current = {
      matchId: match.id,
      keys: Array.from(new Set([...previous.keys, ...currentKeys])).slice(-24),
      status: match.status,
    };

    if (match.mode !== 'pvp' || (previous.status !== 'playing' && match.status !== 'playing')) {
      return;
    }
    for (const event of unseenEvents) {
      if (event.by === 'opponent') playOpponentEvent(event);
    }
  }, [
    match,
    getDiscardOrigin,
    launchDrawCascade,
    triggerCallout,
    triggerShake,
    fxRef,
    lastSeenEventsRef,
    setFlyOrigin,
    setOrbitClockwise,
    setTableNotice,
    soundEnabledRef,
  ]);

  // Trigger summary modal & victory confetti only on a live transition to finished
  // (never when reopening an already finished match from history).
  useEffect(() => {
    if (!match) return;
    const prev = prevMatchStatusRef.current;
    if (prev && prev.id === match.id && prev.status !== 'finished' && match.status === 'finished') {
      pendingAutoSummaryMatchRef.current = match.id;
    }
    prevMatchStatusRef.current = { id: match.id, status: match.status };

    if (botReplay || isBotTransitioning) return;
    if (match.status === 'finished' && pendingAutoSummaryMatchRef.current === match.id) {
      pendingAutoSummaryMatchRef.current = null;
      const didIWin = match.didIWin;
      timers.setNamedTimeout(
        'summary',
        () => {
          setShowSummary(true);
          if (didIWin === true) {
            playDeluxeSound('win', soundEnabledRef.current);
            triggerHaptic(30);
          } else if (didIWin === false) {
            playDeluxeSound('lose', soundEnabledRef.current);
          }
        },
        420,
      );
    }
  }, [
    match,
    botReplay,
    isBotTransitioning,
    timers,
    prevMatchStatusRef,
    pendingAutoSummaryMatchRef,
    setShowSummary,
    soundEnabledRef,
  ]);
}
