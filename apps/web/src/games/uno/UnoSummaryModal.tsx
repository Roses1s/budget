import { type UnoMatchStateDto } from '@budget/shared';
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  Flame,
  Gift,
  Layers,
  RotateCcw,
  Trophy,
  X,
} from 'lucide-react';
import { useEffect } from 'react';
import { useHistoryDismiss } from '../../hooks/useHistoryDismiss';
import { triggerHaptic } from '../../lib/haptics';

interface UnoSummaryModalProps {
  open: boolean;
  match: UnoMatchStateDto;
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

export function UnoSummaryModal({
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
}: UnoSummaryModalProps) {
  useHistoryDismiss(open, onClose, 'uno-summary');

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open || match.status !== 'finished') return null;

  const won = Boolean(match.didIWin);
  const summary = match.matchSummary;
  const canRematch = match.mode !== 'pvp' || Boolean(match.rematchMatchId) || !hasOtherActivePvp;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Итоги партии УНО"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="animate-fade-in fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
    >
      <div className="animate-modal-in relative max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-border bg-surface-elevated p-5 shadow-2xl">
        <button
          type="button"
          onClick={onClose}
          aria-label="Закрыть итоги"
          className="no-select absolute right-3.5 top-3.5 flex h-8 w-8 items-center justify-center rounded-lg text-text-muted hover:bg-surface-subtle hover:text-text"
        >
          <X className="h-4 w-4" />
        </button>

        {/* Outcome Header */}
        <div className="text-center">
          <div
            className={`mx-auto flex h-12 w-12 items-center justify-center rounded-2xl ${
              won ? 'bg-income-soft text-income' : 'bg-expense-soft text-expense'
            }`}
          >
            <Trophy className="h-6 w-6" />
          </div>
          <h2 className={`mt-3 text-lg font-bold ${won ? 'text-income' : 'text-text'}`}>
            {won ? 'Победа в УНО!' : 'Поражение'}
          </h2>
          <p className="mt-0.5 text-xs text-text-secondary">
            {won
              ? `Вы первым сбросили все карты против ${match.opponentName}`
              : `${match.opponentName} быстрее избавился от карт`}
            {match.rules === 'stack' ? ' · Цепочка +2/+4' : ''}
          </p>
        </div>

        {/* Wager */}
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
                      onOpenCoupons();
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

        {/* Head-to-head stats */}
        {summary ? (
          <div className="mt-4 overflow-hidden rounded-xl border border-border bg-bg">
            <div className="grid grid-cols-3 border-b border-border bg-surface-subtle/70 px-3 py-2 text-[11px] font-semibold text-text-muted">
              <span>Показатель</span>
              <span className="text-center text-text">Вы</span>
              <span className="truncate text-center text-text">{match.opponentName}</span>
            </div>

            <div className="divide-y divide-border text-xs">
              <div className="grid grid-cols-3 items-center px-3 py-2.5">
                <span className="inline-flex items-center gap-1 text-text-secondary">
                  <Layers className="h-3.5 w-3.5 shrink-0 text-accent" />
                  <span>Сыграно карт</span>
                </span>
                <span className="text-center font-semibold tabular-nums text-text">
                  {summary.me.cardsPlayed}
                </span>
                <span className="text-center font-semibold tabular-nums text-text">
                  {summary.opponent.cardsPlayed}
                </span>
              </div>

              <div className="grid grid-cols-3 items-center px-3 py-2.5">
                <span className="text-text-secondary">Добрано карт</span>
                <span className="text-center font-medium tabular-nums text-text">
                  {summary.me.cardsDrawn}
                </span>
                <span className="text-center font-medium tabular-nums text-text">
                  {summary.opponent.cardsDrawn}
                </span>
              </div>

              <div className="grid grid-cols-3 items-center px-3 py-2.5">
                <span className="inline-flex items-center gap-1 text-text-secondary">
                  <Flame className="h-3.5 w-3.5 shrink-0 text-warning" />
                  <span>Спецкарты</span>
                </span>
                <span className="text-center font-medium tabular-nums text-text">
                  {summary.me.actionsPlayed}
                </span>
                <span className="text-center font-medium tabular-nums text-text">
                  {summary.opponent.actionsPlayed}
                </span>
              </div>

              <div className="grid grid-cols-3 items-center px-3 py-2.5">
                <span className="text-text-secondary">Поймано УНО</span>
                <span className="text-center font-medium tabular-nums text-text">
                  {summary.me.unoCatches}
                </span>
                <span className="text-center font-medium tabular-nums text-text">
                  {summary.opponent.unoCatches}
                </span>
              </div>

              <div className="grid grid-cols-3 items-center px-3 py-2.5">
                <span className="text-text-secondary">На руках</span>
                <span className="text-center font-medium tabular-nums text-text">
                  {summary.me.cardsLeft}
                </span>
                <span className="text-center font-medium tabular-nums text-text">
                  {summary.opponent.cardsLeft}
                </span>
              </div>
            </div>
          </div>
        ) : null}

        {summary && summary.maxStack >= 4 ? (
          <div className="mt-3 flex items-center justify-center gap-1.5 rounded-xl bg-surface-subtle px-3 py-2 text-xs text-text-secondary">
            <Flame className="h-3.5 w-3.5 shrink-0 text-warning" />
            <span>
              Макс. штраф за раз:{' '}
              <strong className="font-semibold text-text">+{summary.maxStack}</strong>
            </span>
          </div>
        ) : null}

        {/* Actions */}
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
            <span>Посмотреть стол</span>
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
                onOpenActivePvp();
              }}
              className="no-select inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-accent px-3 text-xs font-semibold text-accent-fg active:scale-[0.98]"
            >
              <span>К текущей партии</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
