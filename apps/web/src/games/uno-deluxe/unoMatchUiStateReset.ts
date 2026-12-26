import type { Dispatch, SetStateAction } from 'react';
import type { FlightItem } from './UnoDeluxeFlightLayer';
import type { ActionCallout, BotReplayState, OptimisticFlight } from './utils';

export interface ResetUnoMatchUiStateOptions {
  setSelectedCardIds: Dispatch<SetStateAction<string[]>>;
  setPreArmedUno: Dispatch<SetStateAction<boolean>>;
  setWildPickerCardIds: Dispatch<SetStateAction<string[] | null>>;
  setOptimisticFlight: Dispatch<SetStateAction<OptimisticFlight | null>>;
  setFlights: Dispatch<SetStateAction<FlightItem[]>>;
  setActionCallout: Dispatch<SetStateAction<ActionCallout | null>>;
  setRecentDrawnHandCardId: Dispatch<SetStateAction<string | null>>;
  setIsBotTransitioning: Dispatch<SetStateAction<boolean>>;
  setIsDeckShuffling: Dispatch<SetStateAction<boolean>>;
  setBotReplay: Dispatch<SetStateAction<BotReplayState | null>>;
  setDrawnOverlayReady: Dispatch<SetStateAction<boolean>>;
  setTableNotice: Dispatch<SetStateAction<string | null>>;
  setActionError: Dispatch<SetStateAction<string | null>>;
  setSummaryError: Dispatch<SetStateAction<string | null>>;
  setShowRules: Dispatch<SetStateAction<boolean>>;
  setSurrenderConfirmOpen: Dispatch<SetStateAction<boolean>>;
  setShowPhrases: Dispatch<SetStateAction<boolean>>;
  setShowHistory: Dispatch<SetStateAction<boolean>>;
  setShowMenu: Dispatch<SetStateAction<boolean>>;
}

export function resetUnoMatchUiState({
  setSelectedCardIds,
  setPreArmedUno,
  setWildPickerCardIds,
  setOptimisticFlight,
  setFlights,
  setActionCallout,
  setRecentDrawnHandCardId,
  setIsBotTransitioning,
  setIsDeckShuffling,
  setBotReplay,
  setDrawnOverlayReady,
  setTableNotice,
  setActionError,
  setSummaryError,
  setShowRules,
  setSurrenderConfirmOpen,
  setShowPhrases,
  setShowHistory,
  setShowMenu,
}: ResetUnoMatchUiStateOptions) {
  setSelectedCardIds([]);
  setPreArmedUno(false);
  setWildPickerCardIds(null);
  setOptimisticFlight(null);
  setFlights([]);
  setActionCallout(null);
  setRecentDrawnHandCardId(null);
  setIsBotTransitioning(false);
  setIsDeckShuffling(false);
  setBotReplay(null);
  setDrawnOverlayReady(true);
  setTableNotice(null);
  setActionError(null);
  setSummaryError(null);
  setShowRules(false);
  setSurrenderConfirmOpen(false);
  setShowPhrases(false);
  setShowHistory(false);
  setShowMenu(false);
}
