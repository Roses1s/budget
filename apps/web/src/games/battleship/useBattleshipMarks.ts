import { coordKey, type BattleshipMatchStateDto } from '@budget/shared';
import { useCallback, useEffect, useState, type Dispatch, type SetStateAction } from 'react';
import { BATTLESHIP_MARKS_STORAGE_PREFIX, pruneBattleshipMarks } from '../shared/storageKeys';

function marksStorageKey(matchId: string): string {
  return `${BATTLESHIP_MARKS_STORAGE_PREFIX}${matchId}`;
}

function readMarks(matchId: string | null): Set<string> {
  if (!matchId) return new Set();
  try {
    const raw = localStorage.getItem(marksStorageKey(matchId));
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) {
      return new Set(parsed.filter((item): item is string => typeof item === 'string'));
    }
  } catch {
    // Ignore malformed or unavailable local storage.
  }
  return new Set();
}

function writeMarks(matchId: string, set: Set<string>): void {
  try {
    if (set.size === 0) {
      localStorage.removeItem(marksStorageKey(matchId));
    } else {
      localStorage.setItem(marksStorageKey(matchId), JSON.stringify(Array.from(set)));
    }
  } catch {
    // Ignore unavailable local storage.
  }
}

interface ActiveMatchId {
  id: string;
}

export interface BattleshipMarks {
  markedKeys: Set<string>;
  markMode: boolean;
  setMarkMode: Dispatch<SetStateAction<boolean>>;
  toggleMark: (x: number, y: number) => void;
  removeMark: (key: string) => void;
  clearMarks: () => void;
  pruneMarks: (activeMatchIds: ReadonlySet<string>) => void;
}

/** Owns per-match pencil marks, their persistence and stale-entry cleanup. */
export function useBattleshipMarks(
  matchId: string | null,
  match: BattleshipMatchStateDto | undefined,
  activeMatches: readonly ActiveMatchId[] | undefined,
): BattleshipMarks {
  const [markedKeys, setMarkedKeys] = useState<Set<string>>(() => readMarks(matchId));
  const [markMode, setMarkMode] = useState(false);

  // Prune marks for completed, abandoned, or cleaned-up matches.
  useEffect(() => {
    if (!activeMatches) return;
    pruneBattleshipMarks(new Set(activeMatches.map((activeMatch) => activeMatch.id)));
  }, [activeMatches]);

  // Restore the saved marks and leave mark mode when switching matches.
  useEffect(() => {
    setMarkedKeys(readMarks(matchId));
    setMarkMode(false);
  }, [matchId]);

  // Remove persisted pencil marks once a match is finished or abandoned.
  useEffect(() => {
    if (!matchId || !match) return;
    if (match.status === 'finished' || match.status === 'abandoned') {
      writeMarks(matchId, new Set());
      setMarkedKeys((prev) => (prev.size === 0 ? prev : new Set()));
    }
  }, [matchId, match]);

  // Auto-clean manual pencil marks on cells that now have shots.
  useEffect(() => {
    if (!matchId || !match || match.status === 'finished' || match.status === 'abandoned') return;
    const shotKeys = new Set(match.opponentBoard.myShots.map((shot) => coordKey(shot.x, shot.y)));
    setMarkedKeys((prev) => {
      if (prev.size === 0) return prev;
      let changed = false;
      const next = new Set<string>();
      for (const key of prev) {
        if (shotKeys.has(key)) {
          changed = true;
        } else {
          next.add(key);
        }
      }
      if (!changed) return prev;
      writeMarks(matchId, next);
      return next;
    });
  }, [matchId, match]);

  const toggleMark = useCallback(
    (x: number, y: number) => {
      if (!matchId) return;
      const key = coordKey(x, y);
      setMarkedKeys((prev) => {
        const next = new Set(prev);
        if (next.has(key)) next.delete(key);
        else next.add(key);
        writeMarks(matchId, next);
        return next;
      });
    },
    [matchId],
  );

  const removeMark = useCallback(
    (key: string) => {
      if (!matchId) return;
      setMarkedKeys((prev) => {
        if (!prev.has(key)) return prev;
        const next = new Set(prev);
        next.delete(key);
        writeMarks(matchId, next);
        return next;
      });
    },
    [matchId],
  );

  const clearMarks = useCallback(() => {
    if (!matchId) return;
    const empty = new Set<string>();
    setMarkedKeys(empty);
    writeMarks(matchId, empty);
  }, [matchId]);

  const pruneMarks = useCallback((activeMatchIds: ReadonlySet<string>) => {
    pruneBattleshipMarks(activeMatchIds);
  }, []);

  return { markedKeys, markMode, setMarkMode, toggleMark, removeMark, clearMarks, pruneMarks };
}
