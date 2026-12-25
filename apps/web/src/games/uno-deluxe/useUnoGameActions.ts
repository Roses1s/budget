import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import { formatUnoCardLabel, type UnoMatchStateDto } from '@budget/shared';
import { triggerHaptic } from '../../lib/haptics';
import { playDeluxeSound } from './sound';
import {
  useCallUnoDeluxeMutation,
  useClaimUnoDeluxeWagerMutation,
  useDrawUnoDeluxeCardMutation,
  usePassUnoDeluxeTurnMutation,
  usePlayUnoDeluxeCardsMutation,
  useRematchUnoDeluxeMutation,
  useSurrenderUnoDeluxeMutation,
  useUnoDeluxeReactionMutation,
} from './hooks';
import type { UnoDeluxeEffectsHandle, DeluxeEffectOrigin } from './UnoDeluxeEffectsCanvas';
import type { ActionCallout, BotReplayState } from './utils';
import type { useUnoTimers } from './useUnoTimers';

interface UnoGameActionsOptions {
  matchId: string | null;
  match: UnoMatchStateDto | null;
  activeMatchIdRef: MutableRefObject<string | null>;
  drawMut: ReturnType<typeof useDrawUnoDeluxeCardMutation>;
  playMut: Pick<ReturnType<typeof usePlayUnoDeluxeCardsMutation>, 'isPending'>;
  passMut: ReturnType<typeof usePassUnoDeluxeTurnMutation>;
  unoMut: ReturnType<typeof useCallUnoDeluxeMutation>;
  reactionMut: ReturnType<typeof useUnoDeluxeReactionMutation>;
  rematchMut: ReturnType<typeof useRematchUnoDeluxeMutation>;
  surrenderMut: ReturnType<typeof useSurrenderUnoDeluxeMutation>;
  claimWagerMut: ReturnType<typeof useClaimUnoDeluxeWagerMutation>;
  botReplay: BotReplayState | null;
  isBotTransitioning: boolean;
  setActionError: Dispatch<SetStateAction<string | null>>;
  setSummaryError: Dispatch<SetStateAction<string | null>>;
  setShowPhrases: Dispatch<SetStateAction<boolean>>;
  setCustomPhrase: Dispatch<SetStateAction<string>>;
  setSelectedCardIds: Dispatch<SetStateAction<string[]>>;
  setPreArmedUno: Dispatch<SetStateAction<boolean>>;
  setDrawnOverlayReady: Dispatch<SetStateAction<boolean>>;
  setShowMenu: Dispatch<SetStateAction<boolean>>;
  setSurrenderConfirmOpen: Dispatch<SetStateAction<boolean>>;
  launchDrawCascade: (dir: 'player' | 'opponent', count?: number) => void;
  scheduleBotReplay: (
    nextReplay: BotReplayState,
    delayMs?: number,
    minimumDelayMs?: number,
    finalMatch?: UnoMatchStateDto,
  ) => void;
  highlightDrawnHandCard: (cardId: string | null) => void;
  triggerCallout: (label: string, tone: ActionCallout['tone']) => void;
  triggerShake: () => void;
  getDiscardOrigin: () => DeluxeEffectOrigin | undefined;
  fxRef: MutableRefObject<UnoDeluxeEffectsHandle | null>;
  soundEnabledRef: MutableRefObject<boolean>;
  setTableNotice: Dispatch<SetStateAction<string | null>>;
  openMatch: (id: string) => void;
  closeMatch: () => void;
  showSummary: boolean;
  timers: ReturnType<typeof useUnoTimers>;
}

export function createUnoGameActions(options: UnoGameActionsOptions) {
  const {
    matchId,
    match,
    activeMatchIdRef,
    drawMut,
    playMut,
    passMut,
    unoMut,
    reactionMut,
    rematchMut,
    surrenderMut,
    claimWagerMut,
    botReplay,
    isBotTransitioning,
    setActionError,
    setSummaryError,
    setShowPhrases,
    setCustomPhrase,
    setSelectedCardIds,
    setPreArmedUno,
    setDrawnOverlayReady,
    setShowMenu,
    setSurrenderConfirmOpen,
    launchDrawCascade,
    scheduleBotReplay,
    highlightDrawnHandCard,
    triggerCallout,
    triggerShake,
    getDiscardOrigin,
    fxRef,
    soundEnabledRef,
    setTableNotice,
    openMatch,
    closeMatch,
    showSummary,
    timers,
  } = options;

  const handleDraw = async () => {
    if (
      !match ||
      !matchId ||
      !match.isMyTurn ||
      match.status !== 'playing' ||
      Boolean(match.drawnCardId) ||
      drawMut.isPending ||
      playMut.isPending ||
      botReplay ||
      isBotTransitioning
    ) {
      return;
    }

    const actionMatchId = matchId;
    const handCountBeforeDraw = match.myHand.length;
    setActionError(null);
    setDrawnOverlayReady(false);
    triggerHaptic(12);

    try {
      const result = await drawMut.mutateAsync(actionMatchId);
      if (activeMatchIdRef.current !== actionMatchId) return;
      setSelectedCardIds([]);

      const handAfterPlayerDraw = result.botReplayStart?.myHand ?? result.match.myHand;
      const actualDrawCount = Math.max(0, handAfterPlayerDraw.length - handCountBeforeDraw);
      if (actualDrawCount > 0) {
        launchDrawCascade('player', actualDrawCount);
        playDeluxeSound('draw', soundEnabledRef.current);
      }

      if (result.drawnCard && result.canPlayDrawn) {
        setTableNotice(`Вытянута ${formatUnoCardLabel(result.drawnCard)} — можно сыграть!`);
        timers.setNamedTimeout('drawnOverlay', () => setDrawnOverlayReady(true), 210);
      } else {
        setDrawnOverlayReady(true);
        if (result.drawnCard) {
          highlightDrawnHandCard(result.drawnCard.id);
          setTableNotice(`Вытянута ${formatUnoCardLabel(result.drawnCard)} — не подходит`);
        } else {
          setTableNotice(
            actualDrawCount > 0 ? 'Штрафные карты добраны из колоды' : 'Колода пуста — ход передан',
          );
        }
      }

      if (result.botSteps.length > 0 && result.botReplayStart) {
        const drawFlightMinimumDelay =
          actualDrawCount > 0 ? 310 + (actualDrawCount - 1) * 65 + 40 : 0;
        scheduleBotReplay(
          {
            steps: result.botSteps,
            currentIndex: 0,
            stateBeforeBot: result.botReplayStart,
          },
          360,
          drawFlightMinimumDelay,
          result.match,
        );
      }
    } catch (err) {
      if (activeMatchIdRef.current !== actionMatchId) return;
      setDrawnOverlayReady(true);
      setActionError(err instanceof Error ? err.message : 'Не удалось добрать карту');
      triggerHaptic(30);
    }
  };

  const handlePass = async () => {
    if (
      !match ||
      !matchId ||
      !match.drawnCardId ||
      passMut.isPending ||
      botReplay ||
      isBotTransitioning
    ) {
      return;
    }
    const actionMatchId = matchId;
    const keptDrawnId = match.drawnCardId;
    setActionError(null);
    triggerHaptic(8);

    try {
      const result = await passMut.mutateAsync(actionMatchId);
      if (activeMatchIdRef.current !== actionMatchId) return;
      setSelectedCardIds([]);
      setPreArmedUno(false);
      highlightDrawnHandCard(keptDrawnId);
      if (result.botSteps.length > 0 && result.botReplayStart) {
        scheduleBotReplay(
          {
            steps: result.botSteps,
            currentIndex: 0,
            stateBeforeBot: result.botReplayStart,
          },
          320,
          0,
          result.match,
        );
      }
    } catch (err) {
      if (activeMatchIdRef.current !== actionMatchId) return;
      setActionError(err instanceof Error ? err.message : 'Не удалось пропустить ход');
    }
  };

  const handleUnoAction = async (action: 'declare' | 'catch') => {
    if (!matchId || unoMut.isPending) return;
    const actionMatchId = matchId;
    setActionError(null);
    triggerHaptic(22);
    try {
      await unoMut.mutateAsync({ matchId: actionMatchId, action });
      if (activeMatchIdRef.current !== actionMatchId) return;
      if (action === 'declare') {
        fxRef.current?.emit('uno', '#f59e0b', getDiscardOrigin());
        triggerCallout('УНО!', 'amber');
        playDeluxeSound('uno', soundEnabledRef.current);
        setTableNotice('Вы крикнули «УНО!»');
      } else {
        fxRef.current?.emit('shockwave', '#ef4444', getDiscardOrigin());
        triggerCallout('Пойман +2!', 'red');
        triggerShake();
        playDeluxeSound('penalty', soundEnabledRef.current);
        setTableNotice('Соперник пойман: +2 карты!');
      }
    } catch (err) {
      if (activeMatchIdRef.current !== actionMatchId) return;
      setActionError(err instanceof Error ? err.message : 'Не удалось выполнить действие');
    }
  };

  const handleSendPhrase = async (text: string) => {
    const trimmed = text.trim();
    if (!matchId || !trimmed || reactionMut.isPending) return;
    const actionMatchId = matchId;
    setActionError(null);
    triggerHaptic(8);
    try {
      await reactionMut.mutateAsync({ matchId: actionMatchId, text: trimmed });
      if (activeMatchIdRef.current !== actionMatchId) return;
      setShowPhrases(false);
      setCustomPhrase('');
    } catch (err) {
      if (activeMatchIdRef.current !== actionMatchId) return;
      setActionError(err instanceof Error ? err.message : 'Не удалось отправить фразу');
    }
  };

  const handleRematch = async () => {
    if (!matchId || rematchMut.isPending) return;
    const previousMatchId = matchId;
    if (match?.rematchMatchId) {
      openMatch(match.rematchMatchId);
      return;
    }
    setSummaryError(null);
    triggerHaptic(14);
    try {
      const result = await rematchMut.mutateAsync(previousMatchId);
      if (activeMatchIdRef.current === previousMatchId) openMatch(result.match.id);
    } catch (err) {
      if (activeMatchIdRef.current !== previousMatchId) return;
      const message = err instanceof Error ? err.message : 'Не удалось начать реванш';
      if (showSummary) setSummaryError(message);
      else setActionError(message);
    }
  };

  const handleSurrender = async () => {
    if (!matchId || surrenderMut.isPending) return;
    const actionMatchId = matchId;
    setShowMenu(false);
    triggerHaptic(18);
    try {
      const result = await surrenderMut.mutateAsync(actionMatchId);
      if (activeMatchIdRef.current !== actionMatchId) return;
      if (result.match.status === 'abandoned') closeMatch();
    } catch (err) {
      if (activeMatchIdRef.current !== actionMatchId) return;
      setActionError(err instanceof Error ? err.message : 'Не удалось завершить партию');
    } finally {
      if (activeMatchIdRef.current === actionMatchId) setSurrenderConfirmOpen(false);
    }
  };

  const handleClaimWager = async () => {
    if (!matchId || claimWagerMut.isPending) return;
    const actionMatchId = matchId;
    setSummaryError(null);
    try {
      await claimWagerMut.mutateAsync(actionMatchId);
      if (activeMatchIdRef.current !== actionMatchId) return;
    } catch (err) {
      if (activeMatchIdRef.current !== actionMatchId) return;
      setSummaryError(err instanceof Error ? err.message : 'Не удалось забрать желание');
    }
  };

  return {
    handleDraw,
    handlePass,
    handleUnoAction,
    handleSendPhrase,
    handleRematch,
    handleSurrender,
    handleClaimWager,
  };
}
