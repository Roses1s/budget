import { type BattleshipMatchStateDto } from '@budget/shared';
import * as Dialog from '@radix-ui/react-dialog';
import {
  Anchor,
  ArrowRight,
  CheckCircle2,
  Eye,
  Flame,
  Gift,
  RotateCcw,
  Target,
  Trophy,
  X,
} from 'lucide-react';
import { useHistoryDismiss } from '../../hooks/useHistoryDismiss';
import { triggerHaptic } from '../../lib/haptics';
import { HeadToHeadBadge } from '../shared/HeadToHeadBadge';
import { VictoryConfetti } from '../shared/VictoryConfetti';

interface BattleshipSummaryModalProps {
  open: boolean;
  match: BattleshipMatchStateDto;
  hasOtherActivePvp: boolean;
  claimingWager: boolean;
  rematchPending: boolean;
  claimError: string | null;
  onClose: () => void;
  onClaimWager: () => void;
  onOpenCoupons: () => void;
  onRematch: () => void;
  onOpenActivePvp: () => void;
}

export function BattleshipSummaryModal({
  open,
  match,
  hasOtherActivePvp,
  claimingWager,
  rematchPending,
  claimError,
  onClose,
  onClaimWager,
  onOpenCoupons,
  onRematch,
  onOpenActivePvp,
}: BattleshipSummaryModalProps) {
  const isOpen = open && match.status === 'finished';
  const { dismiss } = useHistoryDismiss(isOpen, onClose, 'bs-summary');

  const won = Boolean(match.didIWin);
  const bySurrender = won ? match.opponentBoard.shipsAlive > 0 : match.myBoard.shipsAlive > 0;
  const summary = match.matchSummary;
  const meAcc = summary?.me.accuracyPercent ?? 0;
  const oppAcc = summary?.opponent.accuracyPercent ?? 0;
  const showStreaks =
    summary !== null && summary.me.bestStreak !== null && summary.opponent.bestStreak !== null;

  const canRematch = match.mode !== 'pvp' || Boolean(match.rematchMatchId) || !hasOtherActivePvp;

  const subtitleText = bySurrender
    ? won
      ? `${match.opponentName} сдался(ась)`
      : 'Вы сдались в этой партии'
    : won
      ? `Вы потопили флот соперника (${match.opponentName})`
      : `${match.opponentName} победил(а) в этой партии`;

  return (
    <Dialog.Root
      open={isOpen}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay
          className="animate-fade-in fixed inset-0 z-50 backdrop-blur-[2px]"
          style={{ backgroundColor: 'var(--scrim)' }}
        />
        <Dialog.Content className="animate-pop-in fixed left-1/2 top-1/2 z-50 max-h-[90dvh] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-border bg-surface-elevated p-5 shadow-2xl focus:outline-none">
          {won ? <VictoryConfetti /> : null}
          {/* Close X */}
          <Dialog.Close asChild>
            <button
              type="button"
              aria-label="Закрыть итоги"
              className="no-select absolute right-3.5 top-3.5 flex h-8 w-8 items-center justify-center rounded-lg text-text-muted hover:bg-surface-subtle hover:text-text"
            >
              <X className="h-4 w-4" />
            </button>
          </Dialog.Close>

          {/* Outcome Header */}
          <div className="text-center">
            <div
              className={`mx-auto flex h-12 w-12 items-center justify-center rounded-2xl ${
                won ? 'bg-income-soft text-income' : 'bg-expense-soft text-expense'
              }`}
            >
              <Trophy className="h-6 w-6" />
            </div>
            <Dialog.Title className={`mt-3 text-lg font-bold ${won ? 'text-income' : 'text-text'}`}>
              {won ? 'Победа!' : 'Поражение'}
            </Dialog.Title>
            <Dialog.Description className="mt-0.5 text-xs text-text-secondary">
              {subtitleText}
              {match.rules === 'salvo' ? ' · Залп' : ''}
            </Dialog.Description>
            {match.mode === 'pvp' ? (
              <div className="mt-2.5 flex justify-center">
                <HeadToHeadBadge gameSlug="battleship" enabled={open} />
              </div>
            ) : null}
          </div>

          {/* Wager ("Партия на желание") */}
          {match.wager ? (
            <div className="mt-4 rounded-xl border border-accent/35 bg-accent-soft/60 p-3.5">
              <div className="flex items-start gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface text-accent">
                  <Gift className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-accent">
                    Партия на желание
                  </div>
                  <div className="mt-0.5 break-words text-sm font-semibold text-text">
                    «{match.wager}»
                  </div>
                </div>
              </div>

              {won ? (
                match.wagerClaimed ? (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-income">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>Купон добавлен в «Мы вдвоём»</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic(8);
                        dismiss(() => onOpenCoupons());
                      }}
                      className="no-select inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline"
                    >
                      <span>Открыть купоны</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={claimingWager}
                    onClick={() => {
                      triggerHaptic(14);
                      onClaimWager();
                    }}
                    className="no-select mt-3 flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl bg-accent px-3 text-xs font-semibold text-accent-fg active:scale-[0.98] disabled:opacity-60"
                  >
                    <Gift className="h-4 w-4" />
                    <span>{claimingWager ? 'Создаём купон…' : 'Забрать купон'}</span>
                  </button>
                )
              ) : (
                <p className="mt-2 text-xs text-text-secondary">
                  {match.wagerClaimed
                    ? `${match.opponentName} забрал(а) купон в «Мы вдвоём» → «Купоны».`
                    : `${match.opponentName} может забрать купон за победу.`}
                </p>
              )}

              {claimError ? <p className="mt-2 text-xs text-expense">{claimError}</p> : null}
            </div>
          ) : null}

          {/* Head-to-head comparison table */}
          {summary ? (
            <div className="mt-4 overflow-hidden rounded-xl border border-border bg-bg">
              <div className="grid grid-cols-3 border-b border-border bg-surface-subtle/70 px-3 py-2 text-[11px] font-semibold text-text-muted">
                <span>Показатель</span>
                <span className="text-center text-text">Вы</span>
                <span className="truncate text-center text-text">{match.opponentName}</span>
              </div>

              <div className="divide-y divide-border text-xs">
                {/* Accuracy */}
                <div className="grid grid-cols-3 items-center px-3 py-2.5">
                  <span className="inline-flex items-center gap-1 text-text-secondary">
                    <Target className="h-3.5 w-3.5 shrink-0 text-accent" />
                    <span>Точность</span>
                  </span>
                  <span
                    className={`text-center font-semibold tabular-nums ${
                      meAcc > oppAcc ? 'text-income' : 'text-text'
                    }`}
                  >
                    {meAcc}%
                  </span>
                  <span
                    className={`text-center font-semibold tabular-nums ${
                      oppAcc > meAcc ? 'text-expense' : 'text-text'
                    }`}
                  >
                    {oppAcc}%
                  </span>
                </div>

                {/* Hits / shots */}
                <div className="grid grid-cols-3 items-center px-3 py-2.5">
                  <span className="text-text-secondary">Попадания</span>
                  <span className="text-center font-medium tabular-nums text-text">
                    {summary.me.hits} / {summary.me.shots}
                  </span>
                  <span className="text-center font-medium tabular-nums text-text">
                    {summary.opponent.hits} / {summary.opponent.shots}
                  </span>
                </div>

                {/* Best hit streak */}
                {showStreaks ? (
                  <div className="grid grid-cols-3 items-center px-3 py-2.5">
                    <span className="inline-flex items-center gap-1 text-text-secondary">
                      <Flame className="h-3.5 w-3.5 shrink-0 text-warning" />
                      <span>Серия</span>
                    </span>
                    <span className="text-center font-medium tabular-nums text-text">
                      {summary.me.bestStreak} подряд
                    </span>
                    <span className="text-center font-medium tabular-nums text-text">
                      {summary.opponent.bestStreak} подряд
                    </span>
                  </div>
                ) : null}

                {/* Sunk ships */}
                <div className="grid grid-cols-3 items-center px-3 py-2.5">
                  <span className="text-text-secondary">Потоплено</span>
                  <span className="text-center font-medium tabular-nums text-text">
                    {summary.me.sunkShips} / 10
                  </span>
                  <span className="text-center font-medium tabular-nums text-text">
                    {summary.opponent.sunkShips} / 10
                  </span>
                </div>
              </div>
            </div>
          ) : null}

          {/* First to sink 4-deck battleship badge */}
          {summary?.firstBattleshipSunkBy ? (
            <div className="mt-3 flex items-center justify-center gap-1.5 rounded-xl bg-surface-subtle px-3 py-2 text-xs text-text-secondary">
              <Anchor className="h-3.5 w-3.5 shrink-0 text-accent" />
              <span>
                Первым(ой) потопил(а) 4-палубный:{' '}
                <strong className="font-semibold text-text">
                  {summary.firstBattleshipSunkBy === 'me' ? 'Вы' : match.opponentName}
                </strong>
              </span>
            </div>
          ) : null}

          {/* Action buttons */}
          <div className="mt-5 flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={() => {
                triggerHaptic(6);
                onClose();
              }}
              className="no-select inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-border bg-bg px-3 text-xs font-medium text-text active:scale-[0.98]"
            >
              <Eye className="h-4 w-4 text-text-secondary" />
              <span>Посмотреть поля</span>
            </button>

            {canRematch ? (
              <button
                type="button"
                disabled={rematchPending}
                onClick={() => {
                  triggerHaptic(12);
                  onRematch();
                }}
                className="no-select inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-accent px-3 text-xs font-semibold text-accent-fg active:scale-[0.98] disabled:opacity-60"
              >
                <RotateCcw className="h-4 w-4" />
                <span>
                  {rematchPending ? 'Создаём…' : match.rematchMatchId ? 'К реваншу' : 'Реванш'}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(8);
                  dismiss(() => onOpenActivePvp());
                }}
                className="no-select inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-accent px-3 text-xs font-semibold text-accent-fg active:scale-[0.98]"
              >
                <span>К текущей партии</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
