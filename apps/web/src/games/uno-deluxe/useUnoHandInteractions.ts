import {
  canPlayUnoCombo,
  type UnoBotReplayStart,
  type UnoCard,
  type UnoColor,
  type UnoMatchStateDto,
} from '@budget/shared';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  type Dispatch,
  type MutableRefObject,
  type SetStateAction,
} from 'react';
import { triggerHaptic } from '../../lib/haptics';
import {
  saveHandSortMode,
  sortHandByMode,
  type BotReplayState,
  type HandSortMode,
  type OptimisticFlight,
} from './utils';

interface UseUnoHandInteractionsOptions {
  matchId: string | null;
  match: UnoMatchStateDto | null;
  botReplay: BotReplayState | null;
  isBotTransitioning: boolean;
  pendingBotReplayStartRef: MutableRefObject<UnoBotReplayStart | null>;
  optimisticFlight: OptimisticFlight | null;
  selectedCardIds: string[];
  setSelectedCardIds: Dispatch<SetStateAction<string[]>>;
  setPreArmedUno: Dispatch<SetStateAction<boolean>>;
  wildPickerCardIds: string[] | null;
  sortMode: HandSortMode;
  setSortMode: Dispatch<SetStateAction<HandSortMode>>;
  handScrollRef: MutableRefObject<HTMLDivElement | null>;
  cardButtonRefs: MutableRefObject<Map<string, HTMLButtonElement>>;
  cardInnerRefs: MutableRefObject<Map<string, HTMLDivElement>>;
  prevSortLeftsRef: MutableRefObject<Map<string, number> | null>;
}

export function useUnoHandInteractions({
  matchId,
  match,
  botReplay,
  isBotTransitioning,
  pendingBotReplayStartRef,
  optimisticFlight,
  selectedCardIds,
  setSelectedCardIds,
  setPreArmedUno,
  wildPickerCardIds,
  sortMode,
  setSortMode,
  handScrollRef,
  cardButtonRefs,
  cardInnerRefs,
  prevSortLeftsRef,
}: UseUnoHandInteractionsOptions) {
  const [handScrollHints, setHandScrollHints] = useState({ left: false, right: false });

  const displayedHand = useMemo(() => {
    const replayStart =
      botReplay?.stateBeforeBot ?? (isBotTransitioning ? pendingBotReplayStartRef.current : null);
    const rawHand = replayStart?.myHand ?? match?.myHand ?? [];
    const filtered = optimisticFlight
      ? rawHand.filter((card) => !optimisticFlight.cardIds.includes(card.id))
      : rawHand;
    return sortHandByMode(filtered, sortMode);
  }, [
    botReplay?.stateBeforeBot,
    isBotTransitioning,
    match?.myHand,
    optimisticFlight,
    pendingBotReplayStartRef,
    sortMode,
  ]);

  const handColorCounts = useMemo<Record<UnoColor, number>>(() => {
    const counts: Record<UnoColor, number> = { red: 0, blue: 0, green: 0, yellow: 0 };
    if (!match) return counts;
    const excluded = new Set(wildPickerCardIds ?? []);
    for (const card of match.myHand) {
      if (excluded.has(card.id) || card.color === 'wild') continue;
      counts[card.color] += 1;
    }
    return counts;
  }, [match, wildPickerCardIds]);

  const syncHandScrollHints = useCallback(() => {
    const element = handScrollRef.current;
    if (!element) return;
    const maxScroll = element.scrollWidth - element.clientWidth;
    if (maxScroll <= 4) {
      setHandScrollHints((previous) =>
        previous.left || previous.right ? { left: false, right: false } : previous,
      );
      return;
    }
    const nextLeft = element.scrollLeft > 8;
    const nextRight = element.scrollLeft < maxScroll - 8;
    setHandScrollHints((previous) =>
      previous.left === nextLeft && previous.right === nextRight
        ? previous
        : { left: nextLeft, right: nextRight },
    );
  }, [handScrollRef]);

  useLayoutEffect(() => {
    const previousLefts = prevSortLeftsRef.current;
    if (!previousLefts) return;
    prevSortLeftsRef.current = null;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    for (const card of displayedHand) {
      const previousLeft = previousLefts.get(card.id);
      const button = cardButtonRefs.current.get(card.id);
      const inner = cardInnerRefs.current.get(card.id);
      if (previousLeft === undefined || !button || !inner || typeof inner.animate !== 'function') {
        continue;
      }
      const nextLeft = button.getBoundingClientRect().left;
      const deltaX = previousLeft - nextLeft;
      if (Math.abs(deltaX) > 2) {
        inner.animate(
          [{ transform: `translate3d(${deltaX}px, 0, 0)` }, { transform: 'translate3d(0, 0, 0)' }],
          { duration: 300, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
        );
      }
    }
  }, [sortMode, displayedHand, cardButtonRefs, cardInnerRefs, prevSortLeftsRef]);

  useEffect(() => {
    const frame = window.requestAnimationFrame(syncHandScrollHints);
    return () => window.cancelAnimationFrame(frame);
  }, [displayedHand.length, syncHandScrollHints]);

  useEffect(() => {
    prevSortLeftsRef.current = null;
  }, [matchId, prevSortLeftsRef]);

  useEffect(() => {
    if (!match) {
      setSelectedCardIds([]);
      setPreArmedUno(false);
      return;
    }
    const validIds = new Set(match.myHand.map((card) => card.id));
    setSelectedCardIds((previous) => previous.filter((id) => validIds.has(id)));
  }, [match, setSelectedCardIds, setPreArmedUno]);

  useEffect(() => {
    if (!match || !match.isMyTurn || match.status !== 'playing') {
      setPreArmedUno(false);
      return;
    }
    const canDropToOne =
      match.myHand.length === 2 ||
      (selectedCardIds.length > 0 && match.myHand.length - selectedCardIds.length === 1);
    if (!canDropToOne) setPreArmedUno(false);
  }, [match, selectedCardIds, setPreArmedUno]);

  const handleToggleSortMode = useCallback(() => {
    triggerHaptic(6);
    const snapshot = new Map<string, number>();
    for (const [id, element] of cardButtonRefs.current.entries()) {
      snapshot.set(id, element.getBoundingClientRect().left);
    }
    prevSortLeftsRef.current = snapshot;
    setSortMode((mode) => {
      const next: HandSortMode = mode === 'color' ? 'value' : 'color';
      saveHandSortMode(next);
      return next;
    });
  }, [setSortMode, cardButtonRefs, prevSortLeftsRef]);

  const comboCompatibleIds = useMemo(() => {
    const ids = new Set<string>();
    if (!match || selectedCardIds.length === 0 || match.pendingDraw > 0 || match.drawnCardId) {
      return ids;
    }
    const baseCards = selectedCardIds
      .map((id) => match.myHand.find((card) => card.id === id))
      .filter((card): card is UnoCard => Boolean(card));
    if (baseCards.length === 0) return ids;
    for (const card of match.myHand) {
      if (selectedCardIds.includes(card.id)) continue;
      if (
        canPlayUnoCombo(
          [...baseCards, card],
          match.topCard,
          match.activeColor,
          match.pendingDraw,
          match.pendingDrawType,
          match.rules,
        )
      ) {
        ids.add(card.id);
      }
    }
    return ids;
  }, [match, selectedCardIds]);

  return {
    displayedHand,
    handScrollHints,
    syncHandScrollHints,
    handleToggleSortMode,
    handColorCounts,
    comboCompatibleIds,
  };
}
