import { type ShotRecord, type ShotResult } from '@budget/shared';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { triggerHaptic } from '../../lib/haptics';
import { type BattleshipBotSpeed } from './constants';
import { playBattleshipSound } from './sound';

export interface BattleshipBotReplayState {
  shots: Array<{ x: number; y: number; result: ShotResult }>;
  revealedCount: number;
  baseIncoming: ShotRecord[];
}

interface SoundEnabledRef {
  readonly current: boolean;
}

export interface BattleshipBotReplay {
  botReplay: BattleshipBotReplayState | null;
  displayedIncomingShots: ShotRecord[];
  activeBotReplayShot: { x: number; y: number; result: ShotResult } | null;
  isCurrentMatch: (matchId: string) => boolean;
  startReplay: (
    shots: Array<{ x: number; y: number; result: ShotResult }>,
    baseIncoming: ShotRecord[],
    matchId: string,
  ) => void;
  skipReplay: () => void;
}

/** Isolates the timed bot-response replay from Battleship's match/actions component. */
export function useBattleshipBotReplay(
  activeMatchId: string | null,
  botSpeed: BattleshipBotSpeed,
  incomingShots: ShotRecord[] | undefined,
  soundEnabledRef: SoundEnabledRef,
): BattleshipBotReplay {
  const [botReplay, setBotReplay] = useState<BattleshipBotReplayState | null>(null);
  const replayTimersRef = useRef<Array<ReturnType<typeof setTimeout>>>([]);
  const mountedRef = useRef(true);
  const activeMatchIdRef = useRef<string | null>(activeMatchId);
  activeMatchIdRef.current = activeMatchId;

  const clearReplayTimers = useCallback(() => {
    for (const timer of replayTimersRef.current) clearTimeout(timer);
    replayTimersRef.current = [];
  }, []);

  const isCurrentMatch = useCallback(
    (matchId: string) => mountedRef.current && activeMatchIdRef.current === matchId,
    [],
  );

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearReplayTimers();
    };
  }, [clearReplayTimers]);

  useEffect(() => {
    clearReplayTimers();
    setBotReplay(null);
  }, [activeMatchId, clearReplayTimers]);

  // If the user switches apps or locks the phone during replay, finish on return so
  // throttled mobile timers cannot leave the board stuck disabled.
  useEffect(() => {
    if (!botReplay) return;
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        clearReplayTimers();
        setBotReplay(null);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [botReplay, clearReplayTimers]);

  const skipReplay = useCallback(() => {
    clearReplayTimers();
    setBotReplay(null);
  }, [clearReplayTimers]);

  const startReplay = useCallback(
    (
      shots: Array<{ x: number; y: number; result: ShotResult }>,
      baseIncoming: ShotRecord[],
      matchId: string,
    ) => {
      if (shots.length === 0 || !isCurrentMatch(matchId)) return;

      clearReplayTimers();
      const stepMs = botSpeed === '2x' ? 150 : 340;
      const endPadMs = botSpeed === '2x' ? 180 : 420;
      setBotReplay({ shots, revealedCount: 0, baseIncoming });

      shots.forEach((shot, idx) => {
        const timer = setTimeout(
          () => {
            if (!isCurrentMatch(matchId)) return;
            setBotReplay((current) => (current ? { ...current, revealedCount: idx + 1 } : null));
            playBattleshipSound(shot.result, soundEnabledRef.current);
            if (shot.result === 'sunk') triggerHaptic(18);
            else if (shot.result === 'hit') triggerHaptic(10);
          },
          (idx + 1) * stepMs,
        );
        replayTimersRef.current.push(timer);
      });

      const endTimer = setTimeout(
        () => {
          if (!isCurrentMatch(matchId)) return;
          setBotReplay(null);
        },
        shots.length * stepMs + endPadMs,
      );
      replayTimersRef.current.push(endTimer);
    },
    [botSpeed, clearReplayTimers, isCurrentMatch, soundEnabledRef],
  );

  const displayedIncomingShots = useMemo<ShotRecord[]>(() => {
    if (!incomingShots) return [];
    if (!botReplay) return incomingShots;
    const revealed = botReplay.shots.slice(0, botReplay.revealedCount).map((shot) => ({
      x: shot.x,
      y: shot.y,
      result: shot.result,
    }));
    return [...botReplay.baseIncoming, ...revealed];
  }, [incomingShots, botReplay]);

  const activeBotReplayShot =
    botReplay && botReplay.revealedCount > 0
      ? (botReplay.shots[botReplay.revealedCount - 1] ?? null)
      : null;

  return {
    botReplay,
    displayedIncomingShots,
    activeBotReplayShot,
    isCurrentMatch,
    startReplay,
    skipReplay,
  };
}
