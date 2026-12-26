import { describe, expect, it, vi } from 'vitest';
import type { ResetUnoMatchUiStateOptions } from './unoMatchUiStateReset';
import { resetUnoMatchUiState } from './unoMatchUiStateReset';

describe('resetUnoMatchUiState', () => {
  it('resets shared match UI state without touching table-lifecycle-owned summary state', () => {
    const calls: Array<[string, unknown]> = [];
    const setter = (name: string) =>
      vi.fn((value: unknown) => {
        calls.push([name, value]);
      });
    const options: ResetUnoMatchUiStateOptions = {
      setSelectedCardIds: setter('selectedCardIds'),
      setPreArmedUno: setter('preArmedUno'),
      setWildPickerCardIds: setter('wildPickerCardIds'),
      setOptimisticFlight: setter('optimisticFlight'),
      setFlights: setter('flights'),
      setActionCallout: setter('actionCallout'),
      setRecentDrawnHandCardId: setter('recentDrawnHandCardId'),
      setIsBotTransitioning: setter('isBotTransitioning'),
      setIsDeckShuffling: setter('isDeckShuffling'),
      setBotReplay: setter('botReplay'),
      setDrawnOverlayReady: setter('drawnOverlayReady'),
      setTableNotice: setter('tableNotice'),
      setActionError: setter('actionError'),
      setSummaryError: setter('summaryError'),
      setShowRules: setter('showRules'),
      setSurrenderConfirmOpen: setter('surrenderConfirmOpen'),
      setShowPhrases: setter('showPhrases'),
      setShowHistory: setter('showHistory'),
      setShowMenu: setter('showMenu'),
    };

    resetUnoMatchUiState(options);

    expect(calls).toEqual([
      ['selectedCardIds', []],
      ['preArmedUno', false],
      ['wildPickerCardIds', null],
      ['optimisticFlight', null],
      ['flights', []],
      ['actionCallout', null],
      ['recentDrawnHandCardId', null],
      ['isBotTransitioning', false],
      ['isDeckShuffling', false],
      ['botReplay', null],
      ['drawnOverlayReady', true],
      ['tableNotice', null],
      ['actionError', null],
      ['summaryError', null],
      ['showRules', false],
      ['surrenderConfirmOpen', false],
      ['showPhrases', false],
      ['showHistory', false],
      ['showMenu', false],
    ]);
  });
});
