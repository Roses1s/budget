import type { UnoBotReplayStart } from '@budget/shared';
import type { MutableRefObject } from 'react';
import type { useUnoTimers } from './useUnoTimers';

type UnoDeckSnapshot = { matchId: string; deckCount: number; moveCount: number } | null;
type UnoTransitionTimerApi = Pick<ReturnType<typeof useUnoTimers>, 'clearAll'>;

interface ClearUnoMatchTransitionResourcesOptions {
  clearActiveDrag: () => void;
  timers: UnoTransitionTimerApi;
  pendingBotReplayStartRef: MutableRefObject<UnoBotReplayStart | null>;
  suppressBotDeckEffectsRef: MutableRefObject<boolean>;
  fliedTopCardIdsRef: MutableRefObject<Set<string>>;
  wildPickerOriginRef: MutableRefObject<DOMRect | null>;
  prevDeckRef: MutableRefObject<UnoDeckSnapshot>;
}

export function clearUnoMatchTransitionResources({
  clearActiveDrag,
  timers,
  pendingBotReplayStartRef,
  suppressBotDeckEffectsRef,
  fliedTopCardIdsRef,
  wildPickerOriginRef,
  prevDeckRef,
}: ClearUnoMatchTransitionResourcesOptions) {
  clearActiveDrag();
  timers.clearAll();
  pendingBotReplayStartRef.current = null;
  suppressBotDeckEffectsRef.current = false;
  fliedTopCardIdsRef.current.clear();
  wildPickerOriginRef.current = null;
  prevDeckRef.current = null;
}
