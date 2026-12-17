import { type GamesOverviewResponse, type GameSlug } from '@budget/shared';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight, Flame, Play, Trophy } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useGamesAttentionQuery } from '../../hooks/useGamesAttention';
import { apiFetch } from '../../lib/api';
import { triggerHaptic } from '../../lib/haptics';
import { GAME_MODULES } from '../registry';

interface GamesLobbyProps {
  compactHeading?: boolean;
}

/**
 * Единое лобби мини-игр (используется и на `/games`, и во вкладке «Вместе → Игры»):
 * блок «Ждут твоего хода», карточка «Общий счёт пары» и каталог всех 5 игр.
 */
export function GamesLobby({ compactHeading = false }: GamesLobbyProps) {
  const attentionQuery = useGamesAttentionQuery(true);
  const overviewQuery = useQuery({
    queryKey: ['games', 'overview'],
    queryFn: () => apiFetch<GamesOverviewResponse>('/api/games/overview'),
    staleTime: 20_000,
  });

  const byGameBadge = attentionQuery.data?.byGame;
  const pendingItems = attentionQuery.data?.pendingItems ?? [];
  const overview = overviewQuery.data;

  return (
    <div className="space-y-4">
      <div>
        {compactHeading ? (
          <h2 className="text-sm font-semibold text-text">Мини-игры для двоих</h2>
        ) : (
          <h1 className="text-lg font-semibold text-text">Мини-игры</h1>
        )}
        <p className="text-xs text-text-muted">Играйте друг с другом онлайн или против бота</p>
      </div>

      {/* Waiting for your turn quick-jump strip */}
      {pendingItems.length > 0 ? (
        <section className="space-y-2 rounded-2xl border border-accent/35 bg-accent-soft/35 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-text">
              Ждут твоего хода ({pendingItems.length})
            </span>
          </div>
          <div className="space-y-1.5">
            {pendingItems.slice(0, 4).map((item) => (
              <Link
                key={item.matchId}
                to={
                  item.gameId === 'battleship' ||
                  item.gameId === 'uno' ||
                  item.gameId === 'uno-deluxe'
                    ? `/games/${item.gameId}?match=${item.matchId}`
                    : `/games/${item.gameId}`
                }
                onClick={() => triggerHaptic(8)}
                className="no-select flex items-center justify-between gap-3 rounded-xl border border-border bg-surface px-3 py-2.5 transition-colors hover:border-accent"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-text">
                    <span className="truncate">{item.gameTitle}</span>
                    {item.opponentName ? (
                      <span className="shrink-0 font-normal text-text-muted">
                        · {item.opponentName}
                      </span>
                    ) : null}
                  </div>
                  <div className="truncate text-[11px] text-accent">{item.actionLabel}</div>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-accent px-2.5 py-1 text-[11px] font-semibold text-accent-fg">
                  <Play className="h-3 w-3" />
                  <span>Ход</span>
                </span>
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      {/* Overall Pair Scoreboard */}
      {overview && overview.allTime.total > 0 ? (
        <section className="rounded-2xl border border-border bg-surface p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-accent-soft text-accent">
                <Trophy className="h-4 w-4" />
              </span>
              <div>
                <div className="text-xs font-semibold text-text">
                  Общий счёт ({overview.myName} : {overview.partnerName ?? 'Партнёр'})
                </div>
                <div className="text-[11px] text-text-muted">
                  За месяц: {overview.thisMonth.myWins} : {overview.thisMonth.partnerWins}
                  {overview.thisMonth.draws > 0 ? ` · ничьих ${overview.thisMonth.draws}` : ''}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {overview.currentStreak ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-warning-soft px-2 py-0.5 text-[11px] font-semibold text-warning">
                  <Flame className="h-3 w-3" />
                  <span>
                    {overview.currentStreak.name} ×{overview.currentStreak.count}
                  </span>
                </span>
              ) : null}
              <span className="text-xl font-bold tabular-nums text-text">
                {overview.allTime.myWins} : {overview.allTime.partnerWins}
              </span>
            </div>
          </div>
        </section>
      ) : null}

      {/* All 5 games grid */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {GAME_MODULES.map((game) => {
          const Icon = game.icon;
          const slug = game.id as GameSlug;
          const badge = byGameBadge?.[slug] ?? 0;
          const perGame = overview?.byGame[slug];
          return (
            <Link
              key={game.id}
              to={`/games/${game.id}`}
              onClick={() => triggerHaptic(8)}
              className="no-select group flex items-center justify-between gap-4 rounded-2xl border border-border bg-surface p-4 transition-colors hover:border-accent hover:bg-surface-subtle/40"
            >
              <div className="flex min-w-0 items-center gap-3.5">
                <span
                  className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-white"
                  style={{ backgroundColor: game.accentColor }}
                >
                  <Icon className="h-6 w-6" />
                  {badge > 0 ? (
                    <span className="absolute -right-1 -top-1 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-expense px-1 text-[10px] font-bold text-white shadow">
                      {badge}
                    </span>
                  ) : null}
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="truncate text-base font-semibold text-text">{game.title}</span>
                    <span className="shrink-0 rounded-md bg-surface-subtle px-1.5 py-0.5 text-[11px] font-medium text-text-muted">
                      {game.playersLabel}
                    </span>
                    {perGame && perGame.totalFinished > 0 ? (
                      <span className="shrink-0 rounded-md bg-accent-soft px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-accent">
                        {perGame.myWins}:{perGame.partnerWins}
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-0.5 text-xs text-text-muted">{game.subtitle}</p>
                </div>
              </div>
              <ChevronRight className="h-5 w-5 shrink-0 text-text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-text" />
            </Link>
          );
        })}
      </div>
    </div>
  );
}
