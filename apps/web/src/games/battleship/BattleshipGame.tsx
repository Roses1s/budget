import { type BattleshipMode, type ShipPlacement } from '@budget/shared';
import {
  ArrowLeft,
  Bot,
  Clock,
  Crosshair,
  Flag,
  RotateCcw,
  Shield,
  Ship,
  Swords,
  Trophy,
  Users,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { triggerHaptic } from '../../lib/haptics';
import { useRealtimeStore } from '../../store/realtime';
import { BattleshipBoard } from './BattleshipBoard';
import { BattleshipSetup } from './BattleshipSetup';
import {
  useBattleshipMatchesQuery,
  useBattleshipMatchQuery,
  useCreateBattleshipMatchMutation,
  useFireShotMutation,
  useSubmitFleetMutation,
  useSurrenderBattleshipMutation,
} from './hooks';

const MODE_LABELS: Record<BattleshipMode, string> = {
  pvp: 'Онлайн 1 на 1',
  bot_medium: 'Бот · средний',
  bot_easy: 'Бот · лёгкий',
};

const SHOT_RESULT_TEXT: Record<'miss' | 'hit' | 'sunk', string> = {
  miss: 'Промах',
  hit: 'Попадание!',
  sunk: 'Корабль потоплен!',
};

export function BattleshipGame() {
  const [searchParams, setSearchParams] = useSearchParams();
  const matchId = searchParams.get('match');

  const [mobileBoardTab, setMobileBoardTab] = useState<'opponent' | 'mine'>('opponent');
  const [surrenderOpen, setSurrenderOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const partnerOnline = useRealtimeStore((s) => s.partnerOnline);
  const matchesQuery = useBattleshipMatchesQuery();
  const matchQuery = useBattleshipMatchQuery(matchId);

  const createMut = useCreateBattleshipMatchMutation();
  const submitFleetMut = useSubmitFleetMutation();
  const fireShotMut = useFireShotMutation();
  const surrenderMut = useSurrenderBattleshipMutation();

  const match = matchQuery.data;

  // On mobile, smoothly focus opponent board when it becomes our turn
  useEffect(() => {
    if (match?.status === 'playing' && match.isMyTurn) {
      setMobileBoardTab('opponent');
    }
  }, [match?.status, match?.isMyTurn]);

  const openMatch = (id: string) => {
    setActionError(null);
    const next = new URLSearchParams(searchParams);
    next.set('match', id);
    setSearchParams(next);
  };

  const backToLobby = () => {
    setActionError(null);
    const next = new URLSearchParams(searchParams);
    next.delete('match');
    setSearchParams(next);
  };

  const handleCreateMatch = async (mode: BattleshipMode) => {
    setActionError(null);
    try {
      const res = await createMut.mutateAsync(mode);
      triggerHaptic(12);
      openMatch(res.match.id);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Не удалось создать матч');
    }
  };

  const handleSubmitFleet = async (ships: ShipPlacement[]) => {
    if (!matchId) return;
    setActionError(null);
    try {
      await submitFleetMut.mutateAsync({ matchId, ships });
      triggerHaptic(14);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Не удалось сохранить расстановку');
    }
  };

  const handleFire = async (x: number, y: number) => {
    if (!matchId || !match || !match.isMyTurn || fireShotMut.isPending) return;
    setActionError(null);
    try {
      const res = await fireShotMut.mutateAsync({ matchId, x, y });
      if (res.result === 'sunk') triggerHaptic(24);
      else if (res.result === 'hit') triggerHaptic(14);
      else triggerHaptic(8);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Не удалось сделать выстрел');
    }
  };

  const handleSurrender = async () => {
    if (!matchId) return;
    setActionError(null);
    try {
      await surrenderMut.mutateAsync(matchId);
      triggerHaptic(16);
      setSurrenderOpen(false);
    } catch (err) {
      setSurrenderOpen(false);
      setActionError(err instanceof Error ? err.message : 'Не удалось завершить матч');
    }
  };

  // ---- ACTIVE MATCH VIEW ----
  if (matchId) {
    return (
      <div className="space-y-4">
        {/* Top bar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={backToLobby}
            className="no-select inline-flex h-10 items-center gap-2 rounded-xl border border-border bg-surface px-3 text-xs font-medium text-text-secondary transition-colors hover:bg-surface-subtle hover:text-text"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>К выбору режима</span>
          </button>

          {match ? (
            <div className="flex items-center gap-2">
              <div className="inline-flex items-center gap-2 rounded-xl border border-border bg-surface px-3 py-2 text-xs font-medium text-text">
                {match.opponentAvatarColor ? (
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: match.opponentAvatarColor }}
                  />
                ) : (
                  <Bot className="h-3.5 w-3.5 text-accent" />
                )}
                <span>{match.opponentName}</span>
              </div>

              {match.status === 'setup' || match.status === 'playing' ? (
                <button
                  type="button"
                  onClick={() => setSurrenderOpen(true)}
                  className="no-select inline-flex h-10 items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-xs font-medium text-expense transition-colors hover:bg-expense-soft"
                >
                  <Flag className="h-3.5 w-3.5" />
                  <span>{match.status === 'playing' ? 'Сдаться' : 'Отменить'}</span>
                </button>
              ) : null}
            </div>
          ) : null}
        </div>

        {matchQuery.isLoading ? (
          <div className="h-80 animate-pulse rounded-2xl border border-border bg-surface" />
        ) : matchQuery.isError || !match ? (
          <div className="rounded-2xl border border-border bg-surface p-5 text-sm text-expense">
            Матч не найден или недоступен.
          </div>
        ) : match.status === 'setup' && !match.myBoard.ready ? (
          <BattleshipSetup
            submitting={submitFleetMut.isPending}
            serverError={actionError}
            onSubmitFleet={handleSubmitFleet}
          />
        ) : match.status === 'setup' && match.myBoard.ready ? (
          /* Waiting for partner to finish placing fleet */
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
            <div className="flex flex-col items-center rounded-2xl border border-border bg-surface px-5 py-8 text-center lg:col-span-5">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-soft text-accent">
                <Clock className="h-6 w-6" />
              </div>
              <h2 className="mt-3 text-base font-semibold text-text">Ваш флот готов!</h2>
              <p className="mt-1 text-sm text-text-muted">
                Ожидаем, пока {match.opponentName} расставит корабли. Бой начнётся автоматически.
              </p>
            </div>

            <div className="rounded-2xl border border-border bg-surface p-4 sm:p-5 lg:col-span-7">
              <div className="mb-3 text-sm font-semibold text-text">Ваш флот</div>
              <BattleshipBoard ships={match.myBoard.ships} ariaLabel="Ваш флот" />
            </div>
          </div>
        ) : (
          /* PLAYING / FINISHED / ABANDONED */
          <div className="space-y-4">
            {/* Status / Victory Banner */}
            {match.status === 'finished' ? (
              <div
                className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 sm:p-5 ${
                  match.didIWin
                    ? 'border-income/30 bg-income-soft'
                    : 'border-expense/30 bg-expense-soft'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
                      match.didIWin ? 'bg-income text-white' : 'bg-expense text-white'
                    }`}
                  >
                    <Trophy className="h-5 w-5" />
                  </div>
                  <div>
                    <div
                      className={`text-base font-semibold ${
                        match.didIWin ? 'text-income' : 'text-expense'
                      }`}
                    >
                      {match.didIWin ? 'Победа!' : 'Поражение'}
                    </div>
                    <div className="text-xs text-text-secondary">
                      {match.didIWin
                        ? `Вы победили (${match.opponentName}) за ${match.moveCount} ходов`
                        : `${match.opponentName} победил · на поле соперника открыт весь флот`}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={createMut.isPending}
                  onClick={() => handleCreateMatch(match.mode)}
                  className="no-select inline-flex h-10 items-center gap-2 rounded-xl bg-accent px-4 text-sm font-medium text-accent-fg transition-opacity hover:opacity-95 disabled:opacity-50"
                >
                  <RotateCcw className="h-4 w-4" />
                  <span>Сыграть ещё</span>
                </button>
              </div>
            ) : match.status === 'abandoned' ? (
              <div className="rounded-2xl border border-border bg-surface p-4 text-sm text-text-muted">
                Матч был отменён до начала боя.
              </div>
            ) : (
              <div
                className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 ${
                  match.isMyTurn ? 'border-accent/40 bg-accent-soft/70' : 'border-border bg-surface'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Crosshair
                    className={`h-5 w-5 shrink-0 ${
                      match.isMyTurn ? 'text-accent' : 'text-text-muted'
                    }`}
                  />
                  <div>
                    <div className="text-sm font-semibold text-text">
                      {match.isMyTurn
                        ? 'Ваш ход — выберите клетку на поле соперника'
                        : `Ход соперника (${match.opponentName})...`}
                    </div>
                    {match.lastShot ? (
                      <div className="text-xs text-text-muted">
                        Последний выстрел ({match.lastShot.by === 'me' ? 'вы' : match.opponentName}
                        ): {SHOT_RESULT_TEXT[match.lastShot.result]}
                      </div>
                    ) : null}
                  </div>
                </div>

                <div className="flex items-center gap-3 text-xs font-semibold tabular-nums">
                  <span className="inline-flex items-center gap-1 text-text">
                    <Shield className="h-3.5 w-3.5 text-accent" />
                    Вы: {match.myBoard.shipsAlive}
                  </span>
                  <span className="inline-flex items-center gap-1 text-text">
                    <Swords className="h-3.5 w-3.5 text-expense" />
                    Соперник: {match.opponentBoard.shipsAlive}
                  </span>
                </div>
              </div>
            )}

            {actionError ? (
              <div className="rounded-xl bg-expense-soft px-3.5 py-2.5 text-xs font-medium text-expense">
                {actionError}
              </div>
            ) : null}

            {/* Mobile board switcher (<1024px) */}
            <div className="grid grid-cols-2 gap-1 rounded-xl border border-border bg-surface p-1 lg:hidden">
              <button
                type="button"
                onClick={() => setMobileBoardTab('opponent')}
                className={`no-select flex h-10 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  mobileBoardTab === 'opponent'
                    ? 'bg-accent-soft text-accent'
                    : 'text-text-secondary hover:text-text'
                }`}
              >
                <Crosshair className="h-3.5 w-3.5" />
                <span>Соперник ({match.opponentBoard.shipsAlive})</span>
              </button>
              <button
                type="button"
                onClick={() => setMobileBoardTab('mine')}
                className={`no-select flex h-10 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  mobileBoardTab === 'mine'
                    ? 'bg-accent-soft text-accent'
                    : 'text-text-secondary hover:text-text'
                }`}
              >
                <Shield className="h-3.5 w-3.5" />
                <span>Мой флот ({match.myBoard.shipsAlive})</span>
              </button>
            </div>

            {/* Dual boards (tabbed on mobile, side-by-side on desktop) */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <section
                className={`rounded-2xl border border-border bg-surface p-3.5 sm:p-5 ${
                  mobileBoardTab === 'opponent' ? 'block' : 'hidden lg:block'
                }`}
              >
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-text">
                    Поле соперника · {match.opponentName}
                  </h3>
                  <span className="text-xs text-text-muted tabular-nums">
                    Осталось: {match.opponentBoard.shipsAlive}
                  </span>
                </div>
                <BattleshipBoard
                  ships={match.opponentBoard.revealedShips}
                  shots={match.opponentBoard.myShots}
                  interactive={match.status === 'playing' && match.isMyTurn}
                  disabled={fireShotMut.isPending}
                  lastShotCoord={
                    match.lastShot?.by === 'me'
                      ? { x: match.lastShot.x, y: match.lastShot.y }
                      : null
                  }
                  onCellClick={handleFire}
                  ariaLabel="Поле соперника"
                />
              </section>

              <section
                className={`rounded-2xl border border-border bg-surface p-3.5 sm:p-5 ${
                  mobileBoardTab === 'mine' ? 'block' : 'hidden lg:block'
                }`}
              >
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-text">Мой флот</h3>
                  <span className="text-xs text-text-muted tabular-nums">
                    Осталось: {match.myBoard.shipsAlive}
                  </span>
                </div>
                <BattleshipBoard
                  ships={match.myBoard.ships}
                  shots={match.myBoard.incomingShots}
                  lastShotCoord={
                    match.lastShot?.by === 'opponent'
                      ? { x: match.lastShot.x, y: match.lastShot.y }
                      : null
                  }
                  ariaLabel="Моё поле"
                />
              </section>
            </div>
          </div>
        )}

        <ConfirmDialog
          open={surrenderOpen}
          onOpenChange={setSurrenderOpen}
          title={match?.status === 'playing' ? 'Сдаться в этом матче?' : 'Отменить матч?'}
          description={
            match?.status === 'playing'
              ? 'Сопернику будет засчитана победа.'
              : 'Матч будет закрыт до начала боя.'
          }
          confirmLabel={match?.status === 'playing' ? 'Сдаться' : 'Отменить'}
          danger
          pending={surrenderMut.isPending}
          onConfirm={handleSurrender}
        />
      </div>
    );
  }

  // ---- LOBBY VIEW ----
  const data = matchesQuery.data;

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-accent-soft text-accent">
          <Ship className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-lg font-semibold text-text">Морской бой</h1>
          <p className="text-xs text-text-muted">
            Поле 10×10 · 10 кораблей · бонусный выстрел при попадании
          </p>
        </div>
      </div>

      {actionError ? (
        <div className="rounded-xl bg-expense-soft px-3.5 py-2.5 text-xs font-medium text-expense">
          {actionError}
        </div>
      ) : null}

      {/* Active matches */}
      {data && data.activeMatches.length > 0 ? (
        <section className="space-y-2.5">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-text-muted">
            Активные матчи
          </h2>
          <div className="space-y-2">
            {data.activeMatches.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => openMatch(m.id)}
                className="no-select flex w-full items-center justify-between gap-3 rounded-2xl border border-accent/40 bg-accent-soft/50 p-4 text-left transition-colors hover:bg-accent-soft"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-semibold text-text">
                      {m.opponentName}
                    </span>
                    <span className="rounded-md bg-surface px-1.5 py-0.5 text-[11px] font-medium text-text-secondary">
                      {MODE_LABELS[m.mode]}
                    </span>
                  </div>
                  <div className="mt-0.5 text-xs text-text-secondary">
                    {m.status === 'setup'
                      ? 'Расстановка кораблей'
                      : m.isMyTurn
                        ? 'Ваш ход!'
                        : 'Ожидается ход соперника'}
                  </div>
                </div>
                <span className="shrink-0 rounded-xl bg-accent px-3 py-2 text-xs font-semibold text-accent-fg">
                  Открыть
                </span>
              </button>
            ))}
          </div>
        </section>
      ) : null}

      {/* Mode selection */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <button
          type="button"
          disabled={createMut.isPending}
          onClick={() => handleCreateMatch('pvp')}
          className="no-select flex flex-col items-start rounded-2xl border border-border bg-surface p-4 text-left transition-colors hover:border-accent hover:bg-surface-subtle/40 disabled:opacity-50"
        >
          <div className="flex w-full items-center justify-between">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-soft text-accent">
              <Users className="h-5 w-5" />
            </span>
            {partnerOnline ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-income-soft px-2 py-0.5 text-[11px] font-medium text-income">
                <span className="h-1.5 w-1.5 rounded-full bg-income" />
                Партнёр в сети
              </span>
            ) : null}
          </div>
          <div className="mt-3 text-sm font-semibold text-text">Онлайн 1 на 1</div>
          <p className="mt-1 text-xs text-text-muted">
            Играйте друг с другом в реальном времени. Матч сохраняется даже если свернуть iPhone.
          </p>
        </button>

        <button
          type="button"
          disabled={createMut.isPending}
          onClick={() => handleCreateMatch('bot_medium')}
          className="no-select flex flex-col items-start rounded-2xl border border-border bg-surface p-4 text-left transition-colors hover:border-accent hover:bg-surface-subtle/40 disabled:opacity-50"
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-warning-soft text-warning">
            <Bot className="h-5 w-5" />
          </span>
          <div className="mt-3 text-sm font-semibold text-text">Бот · средний</div>
          <p className="mt-1 text-xs text-text-muted">
            Ищет корабли по шахматной сетке и умно добивает раненые.
          </p>
        </button>

        <button
          type="button"
          disabled={createMut.isPending}
          onClick={() => handleCreateMatch('bot_easy')}
          className="no-select flex flex-col items-start rounded-2xl border border-border bg-surface p-4 text-left transition-colors hover:border-accent hover:bg-surface-subtle/40 disabled:opacity-50"
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-surface-subtle text-text-secondary">
            <Bot className="h-5 w-5" />
          </span>
          <div className="mt-3 text-sm font-semibold text-text">Бот · лёгкий</div>
          <p className="mt-1 text-xs text-text-muted">
            Стреляет по случайным клеткам — для спокойной партии.
          </p>
        </button>
      </section>

      {/* Scoreboard & Recent matches */}
      {data ? (
        <section className="grid grid-cols-2 gap-3">
          <div className="rounded-2xl border border-border bg-surface p-4">
            <div className="text-xs text-text-muted">Счёт онлайн (PvP)</div>
            <div className="mt-1 text-xl font-semibold text-text tabular-nums">
              {data.stats.pvpMyWins} : {data.stats.pvpPartnerWins}
            </div>
          </div>
          <div className="rounded-2xl border border-border bg-surface p-4">
            <div className="text-xs text-text-muted">Против бота</div>
            <div className="mt-1 text-xl font-semibold text-text tabular-nums">
              {data.stats.botWins} побед · {data.stats.botLosses} пораж.
            </div>
          </div>
        </section>
      ) : null}

      {data && data.recentMatches.length > 0 ? (
        <section className="rounded-2xl border border-border bg-surface p-4">
          <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-text-muted">
            Последние партии
          </h2>
          <ul className="divide-y divide-border">
            {data.recentMatches.map((m) => (
              <li key={m.id}>
                <button
                  type="button"
                  onClick={() => openMatch(m.id)}
                  className="no-select flex w-full items-center justify-between gap-3 py-2.5 text-left hover:opacity-85"
                >
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-text">{m.opponentName}</div>
                    <div className="text-xs text-text-muted">
                      {MODE_LABELS[m.mode]} · {m.moveCount} ходов
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded-lg px-2 py-1 text-xs font-semibold ${
                      m.didIWin ? 'bg-income-soft text-income' : 'bg-expense-soft text-expense'
                    }`}
                  >
                    {m.didIWin ? 'Победа' : 'Поражение'}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

export default BattleshipGame;
