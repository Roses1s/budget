import { type GameSlug } from '@budget/shared';
import { ArrowLeft, ChevronRight } from 'lucide-react';
import { Suspense } from 'react';
import { Link, useParams } from 'react-router-dom';
import { GAME_MODULES, getGameModule } from '../games/registry';
import { useGamesAttentionQuery } from '../hooks/useGamesAttention';

function GameSkeleton() {
  return (
    <div className="space-y-4">
      <div className="h-12 animate-pulse rounded-2xl border border-border bg-surface" />
      <div className="h-72 animate-pulse rounded-2xl border border-border bg-surface" />
    </div>
  );
}

export function GamesPage() {
  const { gameId } = useParams<{ gameId?: string }>();
  const activeModule = getGameModule(gameId);
  const attentionQuery = useGamesAttentionQuery(!activeModule);
  const byGame = attentionQuery.data?.byGame;

  if (gameId && activeModule) {
    const GameComponent = activeModule.Component;
    return (
      <div className="space-y-4">
        <div className="flex items-center">
          <Link
            to="/together?tab=games"
            className="no-select inline-flex items-center gap-1.5 text-xs font-medium text-text-muted transition-colors hover:text-text"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Все мини-игры</span>
          </Link>
        </div>
        <Suspense fallback={<GameSkeleton />}>
          <GameComponent />
        </Suspense>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-semibold text-text">Мини-игры</h1>
        <p className="text-xs text-text-muted">
          Игры для двоих — каждая загружается отдельно и не замедляет бюджет
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {GAME_MODULES.map((game) => {
          const Icon = game.icon;
          const badge = byGame?.[game.id as GameSlug] ?? 0;
          return (
            <Link
              key={game.id}
              to={`/games/${game.id}`}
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

export default GamesPage;
