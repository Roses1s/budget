import { ArrowLeft, ChevronRight, Gamepad2 } from 'lucide-react';
import { Suspense } from 'react';
import { Link, useParams } from 'react-router-dom';
import { GAME_MODULES, getGameModule } from '../games/registry';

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
          Небольшие игры для двоих — загружаются отдельно и не замедляют бюджет
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {GAME_MODULES.map((game) => {
          const Icon = game.icon;
          return (
            <Link
              key={game.id}
              to={`/games/${game.id}`}
              className="no-select group flex items-center justify-between gap-4 rounded-2xl border border-border bg-surface p-4 transition-colors hover:border-accent hover:bg-surface-subtle/40"
            >
              <div className="flex min-w-0 items-center gap-3.5">
                <span
                  className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-white"
                  style={{ backgroundColor: game.accentColor }}
                >
                  <Icon className="h-6 w-6" />
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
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

        {/* Modular placeholder card showing how future games plug in */}
        <div className="flex items-center gap-3.5 rounded-2xl border border-dashed border-border bg-bg/60 p-4">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-surface-subtle text-text-muted">
            <Gamepad2 className="h-6 w-6" />
          </span>
          <div className="min-w-0">
            <div className="text-sm font-medium text-text-secondary">Скоро новые игры</div>
            <p className="mt-0.5 text-xs text-text-muted">
              Каталог модульный — новые игры подключаются отдельными плагинами.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

export default GamesPage;
