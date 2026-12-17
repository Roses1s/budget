import { type GameSlug, type GamesOverviewResponse } from '@budget/shared';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../../lib/api';

interface HeadToHeadBadgeProps {
  gameSlug: GameSlug;
  enabled?: boolean;
  className?: string;
}

/** Показывает компактный общий счёт пары «Вы X : Y Партнёр» по выбранной игре из кэша обзора. */
export function HeadToHeadBadge({
  gameSlug,
  enabled = true,
  className = '',
}: HeadToHeadBadgeProps) {
  const overviewQuery = useQuery({
    queryKey: ['games', 'overview'],
    queryFn: () => apiFetch<GamesOverviewResponse>('/api/games/overview'),
    enabled,
    staleTime: 20_000,
  });

  const data = overviewQuery.data;
  if (!data) return null;
  const row = data.byGame[gameSlug];
  if (!row) return null;
  const total = row.myWins + row.partnerWins + row.draws;
  if (total <= 0) return null;
  const partnerLabel = data.partnerName ?? 'Партнёр';

  return (
    <div
      className={`inline-flex items-center gap-1.5 rounded-full border border-border bg-bg px-3 py-1 text-[11px] font-medium text-text-secondary tabular-nums ${className}`}
    >
      <span>Счёт:</span>
      <span className="font-semibold text-income">Вы {row.myWins}</span>
      <span className="text-text-muted">:</span>
      <span className="font-semibold text-text">
        {row.partnerWins} {partnerLabel}
      </span>
      {row.draws > 0 ? <span className="text-text-muted">({row.draws} н.)</span> : null}
    </div>
  );
}
