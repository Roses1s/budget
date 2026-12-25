import './battleship-animations.css';
import {
  coordKey,
  GAME_WAGER_MAX_LENGTH,
  type BattleshipMode,
  type BattleshipRuleSet,
  type ShipPlacement,
} from '@budget/shared';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { triggerHaptic } from '../../lib/haptics';
import { useRealtimeStore } from '../../store/realtime';
import { playGameSound, readGameSoundEnabled, saveGameSoundEnabled } from '../shared/sound';
import { writeSavedFleet } from './BattleshipSetup';
import { BattleshipActiveView } from './BattleshipActiveView';
import { BattleshipLobby } from './BattleshipLobby';
import { BATTLESHIP_BOT_SPEED_STORAGE_KEY, type BattleshipBotSpeed } from './constants';
import {
  useBattleshipMatchesQuery,
  useBattleshipMatchQuery,
  useClaimBattleshipWagerMutation,
  useCreateBattleshipMatchMutation,
  useFireShotMutation,
  useRematchBattleshipMutation,
  useSendReactionMutation,
  useSubmitFleetMutation,
  useSurrenderBattleshipMutation,
} from './hooks';
import { playBattleshipSound } from './sound';
import { useBattleshipBotReplay } from './useBattleshipBotReplay';
import { useBattleshipMarks } from './useBattleshipMarks';

function readBotSpeed(): BattleshipBotSpeed {
  try {
    return localStorage.getItem(BATTLESHIP_BOT_SPEED_STORAGE_KEY) === '2x' ? '2x' : '1x';
  } catch {
    return '1x';
  }
}

function BattleshipGame() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const matchId = searchParams.get('match');

  const [selectedRules, setSelectedRules] = useState<BattleshipRuleSet>('classic');
  const [wagerInput, setWagerInput] = useState(() =>
    (searchParams.get('wager') ?? '').slice(0, GAME_WAGER_MAX_LENGTH),
  );
  const [mobileBoardTab, setMobileBoardTab] = useState<'opponent' | 'mine'>('opponent');
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => readGameSoundEnabled());
  const [botSpeed, setBotSpeed] = useState<BattleshipBotSpeed>(() => readBotSpeed());
  const toggleBotSpeed = () => {
    setBotSpeed((prev) => {
      const next: BattleshipBotSpeed = prev === '1x' ? '2x' : '1x';
      try {
        localStorage.setItem(BATTLESHIP_BOT_SPEED_STORAGE_KEY, next);
      } catch {
        // ignore
      }
      triggerHaptic(6);
      return next;
    });
  };
  const [surrenderOpen, setSurrenderOpen] = useState(false);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [shotLogOpen, setShotLogOpen] = useState(false);

  const prevMatchStatusRef = useRef<{ id: string; status: string } | null>(null);
  const pendingAutoSummaryMatchRef = useRef<string | null>(null);
  const soundEnabledRef = useRef<boolean>(soundEnabled);
  soundEnabledRef.current = soundEnabled;

  const partnerOnline = useRealtimeStore((s) => s.partnerOnline);
  const matchQuery = useBattleshipMatchQuery(matchId);
  const match = matchQuery.data;
  const matchesQuery = useBattleshipMatchesQuery(!matchId || match?.status === 'finished');

  const marks = useBattleshipMarks(matchId, match, matchesQuery.data?.activeMatches);
  const {
    botReplay,
    displayedIncomingShots,
    activeBotReplayShot,
    isCurrentMatch,
    startReplay,
    skipReplay: skipBotReplay,
  } = useBattleshipBotReplay(matchId, botSpeed, match?.myBoard.incomingShots, soundEnabledRef);
  const { markedKeys, markMode } = marks;

  const createMut = useCreateBattleshipMatchMutation();
  const submitFleetMut = useSubmitFleetMutation();
  const fireShotMut = useFireShotMutation();
  const reactionMut = useSendReactionMutation();
  const rematchMut = useRematchBattleshipMutation();
  const surrenderMut = useSurrenderBattleshipMutation();
  const claimWagerMut = useClaimBattleshipWagerMutation();

  // Consume ?wager= query param passed from the roulette overlay and clean it from the URL
  useEffect(() => {
    const incomingWager = searchParams.get('wager');
    if (!incomingWager) return;
    setWagerInput(incomingWager.trim().slice(0, GAME_WAGER_MAX_LENGTH));
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete('wager');
        return next;
      },
      { replace: true },
    );
  }, [searchParams, setSearchParams]);

  // Load saved marks when switching matches
  useEffect(() => {
    setMobileBoardTab('opponent');
    setShotLogOpen(false);
    setSummaryOpen(false);
    setClaimError(null);
    prevMatchStatusRef.current = null;
    pendingAutoSummaryMatchRef.current = null;
  }, [matchId]);

  // Play win/lose sound & auto-open centered Summary Modal only on a live transition to finished
  // (never when reopening an old completed match from history).
  useEffect(() => {
    if (!match) return;
    const prev = prevMatchStatusRef.current;
    if (prev && prev.id === match.id && prev.status !== 'finished' && match.status === 'finished') {
      pendingAutoSummaryMatchRef.current = match.id;
    }
    prevMatchStatusRef.current = { id: match.id, status: match.status };

    if (
      match.status === 'finished' &&
      !botReplay &&
      pendingAutoSummaryMatchRef.current === match.id
    ) {
      pendingAutoSummaryMatchRef.current = null;
      playBattleshipSound(match.didIWin ? 'win' : 'lose', soundEnabled);
      setSummaryOpen(true);
    }
  }, [match, botReplay, soundEnabled]);

  const toggleSound = () => {
    setSoundEnabled((prev) => {
      const next = !prev;
      saveGameSoundEnabled(next);
      return next;
    });
    triggerHaptic(8);
  };

  const openMatch = (id: string, replace = false) => {
    setActionError(null);
    const next = new URLSearchParams(searchParams);
    next.set('match', id);
    setSearchParams(next, replace ? { replace: true } : undefined);
  };

  const backToLobby = (replace = false) => {
    setActionError(null);
    skipBotReplay();
    const next = new URLSearchParams(searchParams);
    next.delete('match');
    setSearchParams(next, replace ? { replace: true } : undefined);
  };

  const activePvpMatch = useMemo(
    () => matchesQuery.data?.activeMatches.find((m) => m.mode === 'pvp') ?? null,
    [matchesQuery.data],
  );

  const handleCreateMatch = async (
    mode: BattleshipMode,
    rules: BattleshipRuleSet = selectedRules,
  ) => {
    setActionError(null);
    try {
      const cleanWager = mode === 'pvp' ? wagerInput.trim() : '';
      const res = await createMut.mutateAsync({
        mode,
        rules,
        ...(cleanWager ? { wager: cleanWager } : {}),
      });
      triggerHaptic(12);
      if (mode === 'pvp') setWagerInput('');
      openMatch(res.match.id);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Не удалось создать матч');
    }
  };

  const handleClaimWager = async () => {
    if (!matchId || claimWagerMut.isPending) return;
    setClaimError(null);
    try {
      await claimWagerMut.mutateAsync(matchId);
      triggerHaptic(16);
    } catch (err) {
      setClaimError(err instanceof Error ? err.message : 'Не удалось создать купон');
    }
  };

  const handleSubmitFleet = async (ships: ShipPlacement[]) => {
    if (!matchId) return;
    setActionError(null);
    try {
      await submitFleetMut.mutateAsync({ matchId, ships });
      writeSavedFleet(ships);
      triggerHaptic(14);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Не удалось сохранить расстановку');
    }
  };

  const handleToggleMark = (x: number, y: number) => {
    if (!matchId) return;
    triggerHaptic(6);
    marks.toggleMark(x, y);
  };

  const handleClearMarks = () => {
    if (!matchId) return;
    triggerHaptic(8);
    marks.clearMarks();
  };

  const handleFire = async (x: number, y: number) => {
    if (!matchId || !match) return;

    if (botReplay) {
      skipBotReplay();
      return;
    }

    const alreadyShot = match.opponentBoard.myShots.some((s) => s.x === x && s.y === y);

    // Pencil/mark mode works even while waiting for opponent's turn
    if (markMode) {
      if (!alreadyShot) {
        handleToggleMark(x, y);
      }
      return;
    }

    if (!match.isMyTurn || fireShotMut.isPending || alreadyShot) return;

    setActionError(null);
    const prevIncoming = match.myBoard.incomingShots;

    // Clear pencil mark on the cell we are firing at
    const shotKey = coordKey(x, y);
    if (markedKeys.has(shotKey)) {
      marks.removeMark(shotKey);
    }

    const shotMatchId = matchId;
    try {
      const res = await fireShotMut.mutateAsync({ matchId: shotMatchId, x, y });
      if (!isCurrentMatch(shotMatchId)) return;

      playBattleshipSound(res.result, soundEnabledRef.current);
      if (res.result === 'sunk') triggerHaptic(24);
      else if (res.result === 'hit') triggerHaptic(14);
      else triggerHaptic(8);

      // Replay the bot response one shot at a time so every hit stays visible.
      if (res.botShots.length > 0) {
        startReplay(res.botShots, prevIncoming, shotMatchId);
      }
    } catch (err) {
      if (!isCurrentMatch(shotMatchId)) return;
      setActionError(err instanceof Error ? err.message : 'Не удалось сделать выстрел');
    }
  };

  const handleSendReaction = async (text: string) => {
    if (!matchId || reactionMut.isPending) return;
    setActionError(null);
    triggerHaptic(8);
    try {
      await reactionMut.mutateAsync({ matchId, text });
      playGameSound('reaction', soundEnabledRef.current);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Не удалось отправить реакцию');
      triggerHaptic(25);
      throw err;
    }
  };

  const handleRematch = async () => {
    if (!matchId || rematchMut.isPending) return;
    setActionError(null);
    try {
      const res = await rematchMut.mutateAsync(matchId);
      triggerHaptic(14);
      setSummaryOpen(false);
      openMatch(res.match.id, true);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Не удалось создать реванш');
    }
  };

  const handleSurrender = async () => {
    if (!matchId) return;
    setActionError(null);
    try {
      const res = await surrenderMut.mutateAsync(matchId);
      triggerHaptic(16);
      setSurrenderOpen(false);
      if (res.match.status === 'abandoned') {
        backToLobby(true);
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Не удалось завершить матч');
    }
  };

  const handleBotMatchesCleaned = () => {
    const pvpIds = new Set(
      (matchesQuery.data?.activeMatches ?? [])
        .filter((activeMatch) => activeMatch.mode === 'pvp')
        .map((activeMatch) => activeMatch.id),
    );
    marks.pruneMarks(pvpIds);
  };

  if (matchId) {
    return (
      <BattleshipActiveView
        match={match}
        matchQuery={matchQuery}
        activePvpMatch={activePvpMatch}
        actionError={actionError}
        backToLobby={backToLobby}
        openMatch={openMatch}
        toggleBotSpeed={toggleBotSpeed}
        botSpeed={botSpeed}
        toggleSound={toggleSound}
        soundEnabled={soundEnabled}
        setSurrenderOpen={setSurrenderOpen}
        summaryOpen={summaryOpen}
        setSummaryOpen={setSummaryOpen}
        setMobileBoardTab={setMobileBoardTab}
        mobileBoardTab={mobileBoardTab}
        markMode={markMode}
        markedKeys={markedKeys}
        handleFire={handleFire}
        skipBotReplay={skipBotReplay}
        botReplay={botReplay}
        displayedIncomingShots={displayedIncomingShots}
        activeBotReplayShot={activeBotReplayShot}
        shotLogOpen={shotLogOpen}
        setShotLogOpen={setShotLogOpen}
        handleSendReaction={handleSendReaction}
        reactionPending={reactionMut.isPending}
        rematchPending={rematchMut.isPending}
        handleRematch={handleRematch}
        claimWagerPending={claimWagerMut.isPending}
        claimErrorMessage={claimError}
        handleClaimWager={handleClaimWager}
        onOpenCoupons={() => navigate('/together?tab=coupons')}
        surrenderOpen={surrenderOpen}
        surrenderPending={surrenderMut.isPending}
        handleSurrender={handleSurrender}
        submitFleetPending={submitFleetMut.isPending}
        handleSubmitFleet={handleSubmitFleet}
        onCancelMatch={() => {
          setActionError(null);
          setSurrenderOpen(true);
        }}
        fireShotPending={fireShotMut.isPending}
        onClearMarks={handleClearMarks}
        onToggleMarkMode={() => marks.setMarkMode((prev) => !prev)}
      />
    );
  }

  return (
    <BattleshipLobby
      data={matchesQuery.data}
      activePvpMatch={activePvpMatch}
      isLoading={matchesQuery.isLoading}
      isError={matchesQuery.isError}
      isFetching={matchesQuery.isFetching}
      onRefetch={() => void matchesQuery.refetch()}
      selectedRules={selectedRules}
      onSelectRules={setSelectedRules}
      actionError={actionError}
      onOpenMatch={openMatch}
      onCreateMatch={handleCreateMatch}
      creating={createMut.isPending}
      partnerOnline={partnerOnline}
      wagerInput={wagerInput}
      setWagerInput={setWagerInput}
      onCleaned={handleBotMatchesCleaned}
    />
  );
}

export default BattleshipGame;
