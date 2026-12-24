import { ArrowLeft } from 'lucide-react';
import { Suspense } from 'react';
import { Link, Navigate, useLocation, useParams } from 'react-router-dom';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { getGameModule } from '../games/registry';
import { GamesLobby } from '../games/shared/GamesLobby';
import { useLayoutMode } from '../hooks/useLayoutMode';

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
  const { search } = useLocation();
  const layoutMode = useLayoutMode();
  const activeModule = getGameModule(gameId);
  const backTo = layoutMode === 'desktop' ? '/games' : '/together?tab=games';

  if (gameId === 'uno') {
    return <Navigate to={`/games/uno-deluxe${search}`} replace />;
  }

  if (gameId && !activeModule) {
    return <Navigate to="/games" replace />;
  }

  if (gameId && activeModule) {
    const GameComponent = activeModule.Component;
    return (
      <div className="space-y-4">
        <div className="flex items-center">
          <Link
            to={backTo}
            className="no-select inline-flex items-center gap-1.5 text-xs font-medium text-text-muted transition-colors hover:text-text"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Все мини-игры</span>
          </Link>
        </div>
        <ErrorBoundary resetKey={gameId} inline fallbackTo={backTo} fallbackLabel="Все мини-игры">
          <Suspense fallback={<GameSkeleton />}>
            <GameComponent />
          </Suspense>
        </ErrorBoundary>
      </div>
    );
  }

  return <GamesLobby />;
}

export default GamesPage;
