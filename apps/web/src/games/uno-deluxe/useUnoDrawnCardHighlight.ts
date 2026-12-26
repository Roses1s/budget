import { useCallback, useState, type MutableRefObject } from 'react';
import type { useUnoTimers } from './useUnoTimers';

type DrawnCardHighlightTimerApi = Pick<
  ReturnType<typeof useUnoTimers>,
  'setNamedRaf' | 'setNamedTimeout'
>;

interface UseUnoDrawnCardHighlightOptions {
  cardButtonRefs: MutableRefObject<Map<string, HTMLButtonElement>>;
  timers: DrawnCardHighlightTimerApi;
}

export function useUnoDrawnCardHighlight({
  cardButtonRefs,
  timers,
}: UseUnoDrawnCardHighlightOptions) {
  const [recentDrawnHandCardId, setRecentDrawnHandCardId] = useState<string | null>(null);

  const highlightDrawnHandCard = useCallback(
    (cardId: string | null) => {
      if (!cardId) return;
      setRecentDrawnHandCardId(cardId);
      timers.setNamedRaf('drawnHighlight', () => {
        const button = cardButtonRefs.current.get(cardId);
        if (button && typeof button.scrollIntoView === 'function') {
          button.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
        }
      });
      timers.setNamedTimeout('drawnHighlight', () => setRecentDrawnHandCardId(null), 950);
    },
    [cardButtonRefs, timers],
  );

  return { recentDrawnHandCardId, setRecentDrawnHandCardId, highlightDrawnHandCard };
}
