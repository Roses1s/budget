import type { MouseEvent } from 'react';
import type { UnoCard, UnoColor } from '@budget/shared';
import { triggerHaptic } from '../../lib/haptics';
import { playDeluxeSound } from './sound';
import type { UnoDeluxeGameController } from './useUnoDeluxeGameController';
import { cycleComboFinalColor, getBotReplayDisplayState, getComboColorVariants } from './utils';
import { DELUXE_COLORS } from './UnoDeluxeCard';
import { TABLE_THEMES } from './utils';

export function useUnoDeluxeTableViewModel(controller: UnoDeluxeGameController) {
  const {
    tableTheme,
    botStepLandedIdx,
    pendingBotReplayStartRef,
    botReplay,
    isBotTransitioning,
    playMut,
    drawMut,
    passMut,
    meData,
    suppressNextClickRef,
    setSelectedCardIds,
    setShowMenu,
    setShowPhrases,
    setShowHistory,
    showMenu,
    showPhrases,
    showHistory,
    partnerOnline,
    partnerMatchKey,
    orbitClockwise,
    match,
    displayedHand,
    optimisticFlight,
    selectedCardIds,
    comboCompatibleIds,
    soundEnabled,
  } = controller;

  const theme = TABLE_THEMES[tableTheme];
  const replayDisplayState = botReplay
    ? getBotReplayDisplayState(
        botReplay.stateBeforeBot,
        botReplay.steps,
        botReplay.currentIndex,
        botStepLandedIdx >= botReplay.currentIndex,
      )
    : null;
  const transitionDisplayState = isBotTransitioning ? pendingBotReplayStartRef.current : null;
  const botDisplayState = replayDisplayState ?? transitionDisplayState;

  const displayedTopCard: UnoCard | null = optimisticFlight
    ? optimisticFlight.landed
      ? optimisticFlight.card
      : (optimisticFlight.previousTopCard ?? match?.topCard ?? null)
    : (botDisplayState?.topCard ?? match?.topCard ?? null);

  const displayedActiveColor: UnoColor = optimisticFlight
    ? optimisticFlight.landed
      ? optimisticFlight.color
      : (botDisplayState?.activeColor ?? match?.activeColor ?? optimisticFlight.color)
    : (botDisplayState?.activeColor ?? match?.activeColor ?? 'red');

  const displayedOppCount = botDisplayState?.opponentCardCount ?? match?.opponentCardCount ?? 0;
  const displayedPendingDraw = botDisplayState?.pendingDraw ?? match?.pendingDraw ?? 0;
  const displayedOpponentUno =
    botDisplayState?.opponentUnoDeclared ?? Boolean(match?.opponentUnoDeclared);
  const displayedDeckCount = botDisplayState?.deckCount ?? match?.deckCount ?? 0;
  const displayedPrevCards: UnoCard[] = optimisticFlight
    ? optimisticFlight.landed && optimisticFlight.previousTopCard
      ? [...(match?.previousTopCards.slice(-3) ?? []), optimisticFlight.previousTopCard]
      : (match?.previousTopCards ?? [])
    : (botDisplayState?.previousTopCards ?? match?.previousTopCards ?? []);

  const activePalette = DELUXE_COLORS[displayedActiveColor];
  const botBusy = Boolean(botReplay) || isBotTransitioning;
  const busy = playMut.isPending || drawMut.isPending || passMut.isPending || botBusy;
  const playableSet = new Set(match?.playableCardIds ?? []);
  const isPlayerTurn = Boolean(match && match.isMyTurn && match.status === 'playing' && !botBusy);
  const drawnCardObj = match?.drawnCardId
    ? (match.myHand.find((card) => card.id === match.drawnCardId) ?? null)
    : null;

  const canPreArmUno = Boolean(
    isPlayerTurn &&
    !busy &&
    match &&
    ((match.myHand.length === 2 && (match.playableCardIds.length > 0 || Boolean(drawnCardObj))) ||
      (selectedCardIds.length > 0 && match.myHand.length - selectedCardIds.length === 1)),
  );
  const isMatchPoint = Boolean(
    match && match.status === 'playing' && displayedHand.length === 1 && !optimisticFlight,
  );

  const oppVisualCount = Math.min(displayedOppCount, 12);
  const isLargeHand = displayedHand.length > 8;
  const myName = meData?.user.name ?? 'Вы';

  const selectedCards =
    match && selectedCardIds.length > 0
      ? selectedCardIds
          .map((id) => match.myHand.find((card) => card.id === id))
          .filter((card): card is UnoCard => Boolean(card))
      : [];
  const comboRemainingIds =
    comboCompatibleIds.size > 0
      ? displayedHand.filter((card) => comboCompatibleIds.has(card.id)).map((card) => card.id)
      : [];
  const firstSelectedCard = selectedCards[0] ?? null;
  const lastSelectedCard = selectedCards[selectedCards.length - 1] ?? null;
  const comboTargetColor: UnoColor | null =
    lastSelectedCard && lastSelectedCard.color !== 'wild' ? lastSelectedCard.color : null;
  const showComboBar = Boolean(
    isPlayerTurn &&
    !drawnCardObj &&
    selectedCards.length > 0 &&
    (comboRemainingIds.length > 0 || selectedCards.length > 1),
  );
  const totalComboCount = selectedCards.length + comboRemainingIds.length;
  const comboContext =
    match && selectedCards.length > 1
      ? {
          topCard: match.topCard,
          activeColor: match.activeColor,
          pendingDraw: match.pendingDraw,
          pendingDrawType: match.pendingDrawType,
          rules: match.rules,
        }
      : null;
  const canCycleComboColor =
    comboContext !== null && getComboColorVariants(selectedCards, comboContext).length >= 2;

  const handleSelectAllCombo = () => {
    if (comboRemainingIds.length === 0 || busy) return;
    setSelectedCardIds([...selectedCardIds, ...comboRemainingIds]);
    playDeluxeSound('select', soundEnabled);
    triggerHaptic(10);
  };

  const handleCycleComboColor = () => {
    if (!comboContext || busy) return;
    const nextIds = cycleComboFinalColor(selectedCards, comboContext);
    if (!nextIds) return;
    setSelectedCardIds(nextIds);
    playDeluxeSound('select', soundEnabled);
    triggerHaptic(8);
  };

  const handleTableSurfaceClick = (event: MouseEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement | null;
    if (!target) return;
    if (target.closest('button, a, input, [role="dialog"], [data-uno-popover]')) return;
    if (showMenu) setShowMenu(false);
    if (showPhrases) setShowPhrases(false);
    if (showHistory) setShowHistory(false);
    if (selectedCardIds.length > 0 && !suppressNextClickRef.current) setSelectedCardIds([]);
  };

  return {
    theme,
    replayDisplayState,
    transitionDisplayState,
    botDisplayState,
    displayedTopCard,
    displayedActiveColor,
    displayedOppCount,
    displayedPendingDraw,
    displayedOpponentUno,
    displayedDeckCount,
    displayedPrevCards,
    activePalette,
    botBusy,
    busy,
    playableSet,
    isPlayerTurn,
    drawnCardObj,
    canPreArmUno,
    isMatchPoint,
    oppVisualCount,
    isLargeHand,
    myName,
    selectedCards,
    comboRemainingIds,
    firstSelectedCard,
    comboTargetColor,
    showComboBar,
    totalComboCount,
    comboContext,
    canCycleComboColor,
    handleSelectAllCombo,
    handleCycleComboColor,
    handleTableSurfaceClick,
    partnerOnline,
    partnerMatchKey,
    orbitClockwise,
  };
}

export type UnoDeluxeTableViewModel = ReturnType<typeof useUnoDeluxeTableViewModel>;
