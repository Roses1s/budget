import { ConfirmDialog } from '../../components/ConfirmDialog';
import { GameSummaryModal } from '../shared/GameSummaryModal';
import { formatMovesCount } from '../shared/format';
import { UnoDeluxeColorWheel } from './UnoDeluxeColorWheel';
import { UnoDeluxeRulesModal } from './UnoDeluxeRulesModal';
import { playDeluxeSound } from './sound';
import type { UnoDeluxeGameController } from './useUnoDeluxeGameController';

export function UnoTableModals({ controller }: { controller: UnoDeluxeGameController }) {
  const {
    wildPickerCardIds,
    handColorCounts,
    match,
    preArmedUno,
    setPreArmedUno,
    soundEnabled,
    wildPickerOriginRef,
    executePlay,
    closeWildPicker,
    showRules,
    closeRules,
    surrenderConfirmOpen,
    setSurrenderConfirmOpen,
    surrenderMut,
    handleSurrender,
    showSummary,
    setShowSummary,
    setSummaryError,
    claimWagerMut,
    handleClaimWager,
    summaryError,
    rematchMut,
    handleRematch,
  } = controller;

  return (
    <>
      {/* Radial Color Wheel for Wild / +4 with per-color hand card count hints */}
      <UnoDeluxeColorWheel
        open={Boolean(wildPickerCardIds)}
        colorCounts={handColorCounts}
        showUnoToggle={Boolean(
          match && wildPickerCardIds && match.myHand.length - wildPickerCardIds.length === 1,
        )}
        unoArmed={preArmedUno}
        onToggleUno={() => {
          playDeluxeSound('select', soundEnabled);
          setPreArmedUno((v) => !v);
        }}
        onSelect={(color) => {
          if (!wildPickerCardIds) return;
          const originRect = wildPickerOriginRef.current ?? undefined;
          wildPickerOriginRef.current = null;
          void executePlay(wildPickerCardIds, color, originRect);
        }}
        onClose={closeWildPicker}
      />

      {/* Rules Modal */}
      <UnoDeluxeRulesModal open={showRules} onClose={closeRules} />

      {/* Surrender / cancel confirmation */}
      <ConfirmDialog
        open={surrenderConfirmOpen}
        onOpenChange={setSurrenderConfirmOpen}
        title={
          match?.moveCount === 0 && !match.drawnCardId
            ? 'Отменить партию?'
            : 'Сдаться в этой партии?'
        }
        description={
          match?.moveCount === 0 && !match.drawnCardId
            ? 'Партия ещё не началась — она будет отменена без зачёта в счёт.'
            : 'Победа в партии будет засчитана сопернику.'
        }
        confirmLabel={match?.moveCount === 0 && !match.drawnCardId ? 'Отменить партию' : 'Сдаться'}
        pending={surrenderMut.isPending}
        onConfirm={() => void handleSurrender()}
      />

      {/* Summary Modal (z-50 over table) */}
      {match ? (
        <GameSummaryModal
          open={showSummary}
          onClose={() => {
            setShowSummary(false);
            setSummaryError(null);
          }}
          gameSlug="uno-deluxe"
          isPvp={match.mode === 'pvp'}
          outcome={match.didIWin === true ? 'win' : match.didIWin === false ? 'lose' : 'draw'}
          title={
            match.didIWin === true
              ? 'Победа в УНО!'
              : match.didIWin === false
                ? 'Соперник победил'
                : 'Партия завершена'
          }
          subtitle={
            match.didIWin === true
              ? `Вы сбросили все карты за ${formatMovesCount(match.moveCount)}`
              : match.didIWin === false
                ? `Победитель — ${match.opponentName} (${formatMovesCount(match.moveCount)})`
                : `Ничья · ${formatMovesCount(match.moveCount)}`
          }
          metrics={
            match.matchSummary
              ? [
                  { label: 'Сыграно карт', value: `${match.matchSummary.me.cardsPlayed}` },
                  { label: 'Добрано карт', value: `${match.matchSummary.me.cardsDrawn}` },
                  { label: 'Спецкарт', value: `${match.matchSummary.me.actionsPlayed}` },
                  {
                    label: 'Макс. стек',
                    value:
                      match.matchSummary.maxStack > 0 ? `+${match.matchSummary.maxStack}` : '—',
                  },
                ]
              : []
          }
          wager={match.wager}
          wagerCouponId={match.wagerCouponId}
          canClaimWager={
            match.mode === 'pvp' &&
            match.didIWin === true &&
            Boolean(match.wager) &&
            !match.wagerCouponId
          }
          claimPending={claimWagerMut.isPending}
          onClaimWager={() => void handleClaimWager()}
          error={summaryError}
          primaryActionLabel={
            rematchMut.isPending ? 'Создаём...' : match.rematchMatchId ? 'К реваншу' : 'Реванш'
          }
          primaryActionPending={rematchMut.isPending}
          onPrimaryAction={() => void handleRematch()}
        />
      ) : null}
    </>
  );
}
