import type { GomokuMatchDto } from '@budget/shared';
import { GOMOKU_DIFFICULTY_LABELS } from './constants';

interface GomokuRecentMatchesProps {
  matches: readonly GomokuMatchDto[];
  onSelect: (matchId: string) => void;
}

export function GomokuRecentMatches({ matches, onSelect }: GomokuRecentMatchesProps) {
  if (matches.length === 0) return null;

  return (
    <section className="rounded-2xl border border-border bg-surface p-4">
      <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-text-muted">
        Недавние партии
      </h2>
      <div className="divide-y divide-border">
        {matches.slice(0, 6).map((match) => {
          const wagerStatus = match.wagerCouponId
            ? 'Купон получен'
            : match.winnerSymbol === match.mySymbol && !match.isDraw
              ? 'Можно забрать'
              : 'Не забрано';

          return (
            <button
              key={match.id}
              type="button"
              onClick={() => onSelect(match.id)}
              className="no-select flex w-full flex-col items-stretch gap-1.5 py-2 text-left text-xs hover:text-accent"
            >
              <span className="flex w-full items-center justify-between gap-2">
                <span className="min-w-0 flex-1 truncate text-text">
                  {match.mode === 'pvp'
                    ? `vs ${match.opponentName ?? 'партнёр'}`
                    : `Бот (${GOMOKU_DIFFICULTY_LABELS[match.botDifficulty ?? 'medium']})`}{' '}
                  · Поле {match.boardSize}×{match.boardSize} · {match.moveCount} ход.
                </span>
                <span
                  className={`shrink-0 font-semibold ${
                    match.winnerSymbol === match.mySymbol
                      ? 'text-income'
                      : match.isDraw
                        ? 'text-text-secondary'
                        : 'text-text-muted'
                  }`}
                >
                  {match.isDraw
                    ? 'Ничья'
                    : match.winnerSymbol === match.mySymbol
                      ? 'Победа'
                      : 'Поражение'}
                </span>
              </span>
              {match.wager ? (
                <span className="flex w-full flex-wrap items-baseline gap-x-1.5 gap-y-0.5 leading-snug">
                  <span className="shrink-0 text-text-muted">Желание:</span>
                  <span className="min-w-0 flex-1 whitespace-normal break-words text-text-secondary">
                    {match.wager}
                  </span>
                  <span
                    className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                      match.wagerCouponId
                        ? 'bg-income-soft text-income'
                        : match.winnerSymbol === match.mySymbol && !match.isDraw
                          ? 'bg-accent-soft text-accent'
                          : 'bg-surface-subtle text-text-muted'
                    }`}
                  >
                    {wagerStatus}
                  </span>
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    </section>
  );
}
