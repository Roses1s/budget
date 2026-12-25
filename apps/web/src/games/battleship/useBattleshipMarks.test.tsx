// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { type BattleshipMatchStateDto, type ShotRecord } from '@budget/shared';
import { BATTLESHIP_MARKS_STORAGE_PREFIX } from '../shared/storageKeys';
import { useBattleshipMarks } from './useBattleshipMarks';

function makeMatch(status: string, myShots: ShotRecord[] = []): BattleshipMatchStateDto {
  return {
    status,
    opponentBoard: { myShots },
  } as unknown as BattleshipMatchStateDto;
}

function marksKey(matchId: string): string {
  return `${BATTLESHIP_MARKS_STORAGE_PREFIX}${matchId}`;
}

afterEach(() => {
  cleanup();
  localStorage.clear();
});

beforeEach(() => {
  localStorage.clear();
});

describe('useBattleshipMarks', () => {
  it('restores, toggles, persists, and clears marks on cells that are shot', () => {
    localStorage.setItem(marksKey('match-1'), '["0,0","2,3"]');
    const { result, rerender } = renderHook(
      ({ match }: { match: BattleshipMatchStateDto }) =>
        useBattleshipMarks('match-1', match, undefined),
      { initialProps: { match: makeMatch('playing') } },
    );

    expect(result.current.markedKeys).toEqual(new Set(['0,0', '2,3']));
    act(() => {
      result.current.toggleMark(4, 5);
    });
    expect(result.current.markedKeys).toEqual(new Set(['0,0', '2,3', '4,5']));
    expect(localStorage.getItem(marksKey('match-1'))).toBe('["0,0","2,3","4,5"]');

    rerender({
      match: makeMatch('playing', [{ x: 0, y: 0, result: 'miss' }]),
    });
    expect(result.current.markedKeys).toEqual(new Set(['2,3', '4,5']));
    expect(localStorage.getItem(marksKey('match-1'))).toBe('["2,3","4,5"]');
  });

  it('restores the next match marks and removes entries after finish or cleanup', () => {
    localStorage.setItem(marksKey('match-1'), '["1,1"]');
    localStorage.setItem(marksKey('match-2'), '["2,2"]');
    const { result, rerender } = renderHook(
      ({
        matchId,
        match,
        activeMatches,
      }: {
        matchId: string;
        match: BattleshipMatchStateDto;
        activeMatches: Array<{ id: string }>;
      }) => useBattleshipMarks(matchId, match, activeMatches),
      {
        initialProps: {
          matchId: 'match-1',
          match: makeMatch('playing'),
          activeMatches: [{ id: 'match-1' }, { id: 'match-2' }],
        },
      },
    );

    expect(result.current.markedKeys).toEqual(new Set(['1,1']));
    expect(localStorage.getItem(marksKey('match-1'))).toBe('["1,1"]');

    rerender({
      matchId: 'match-2',
      match: makeMatch('playing'),
      activeMatches: [{ id: 'match-2' }],
    });
    expect(result.current.markedKeys).toEqual(new Set(['2,2']));

    rerender({
      matchId: 'match-2',
      match: makeMatch('finished'),
      activeMatches: [{ id: 'match-2' }],
    });
    expect(result.current.markedKeys).toEqual(new Set());
    expect(localStorage.getItem(marksKey('match-2'))).toBeNull();
  });
});
