import {
  BATTLESHIP_QUICK_PHRASES,
  formatCoord,
  type BattleshipMatchStateDto,
  type BattleshipMatchSummaryDto,
  type ShipPlacement,
  type ShotRecord,
  type ShotResult,
} from '@budget/shared';
import {
  ArrowLeft,
  BarChart3,
  Bookmark,
  ChevronDown,
  ChevronUp,
  Clock,
  Crosshair,
  Flag,
  Gift,
  Loader2,
  RefreshCw,
  RotateCcw,
  Shield,
  Swords,
  Trophy,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import type { Dispatch, SetStateAction } from 'react';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { triggerHaptic } from '../../lib/haptics';
import { GameReactionBar } from '../shared/GameReactionBar';
import { PartnerOnlineBadge } from '../shared/PartnerOnlineBadge';
import { formatShotsCount } from '../shared/format';
import { BattleshipBoard } from './BattleshipBoard';
import { BattleshipSetup } from './BattleshipSetup';
import { BattleshipSummaryModal } from './BattleshipSummaryModal';
import { type BattleshipBotSpeed, MODE_LABELS, SHOT_RESULT_TEXT } from './constants';
import { FleetTiersBar } from './FleetTiersBar';
import { type BattleshipBotReplayState } from './useBattleshipBotReplay';

interface BattleshipActiveViewProps {
  match: BattleshipMatchStateDto | undefined;
  matchQuery: {
    isLoading: boolean;
    isError: boolean;
    isFetching: boolean;
    refetch: () => Promise<unknown>;
  };
  activePvpMatch: BattleshipMatchSummaryDto | null;
  actionError: string | null;
  backToLobby: (replace?: boolean) => void;
  openMatch: (id: string, replace?: boolean) => void;
  toggleBotSpeed: () => void;
  botSpeed: BattleshipBotSpeed;
  toggleSound: () => void;
  soundEnabled: boolean;
  setSurrenderOpen: Dispatch<SetStateAction<boolean>>;
  summaryOpen: boolean;
  setSummaryOpen: Dispatch<SetStateAction<boolean>>;
  setMobileBoardTab: Dispatch<SetStateAction<'opponent' | 'mine'>>;
  mobileBoardTab: 'opponent' | 'mine';
  markMode: boolean;
  markedKeys: Set<string>;
  handleFire: (x: number, y: number) => void;
  skipBotReplay: () => void;
  botReplay: BattleshipBotReplayState | null;
  displayedIncomingShots: ShotRecord[];
  activeBotReplayShot: { x: number; y: number; result: ShotResult } | null;
  shotLogOpen: boolean;
  setShotLogOpen: Dispatch<SetStateAction<boolean>>;
  handleSendReaction: (text: string) => Promise<void>;
  reactionPending: boolean;
  rematchPending: boolean;
  handleRematch: () => Promise<void>;
  claimWagerPending: boolean;
  claimErrorMessage: string | null;
  handleClaimWager: () => Promise<void>;
  onOpenCoupons: () => void;
  surrenderOpen: boolean;
  surrenderPending: boolean;
  handleSurrender: () => Promise<void>;
  submitFleetPending: boolean;
  handleSubmitFleet: (ships: ShipPlacement[]) => Promise<void>;
  onCancelMatch: () => void;
  fireShotPending: boolean;
  onClearMarks: () => void;
  onToggleMarkMode: () => void;
}

export function BattleshipActiveView({
  match,
  matchQuery,
  activePvpMatch,
  actionError,
  backToLobby,
  openMatch,
  toggleBotSpeed,
  botSpeed,
  toggleSound,
  soundEnabled,
  setSurrenderOpen,
  summaryOpen,
  setSummaryOpen,
  setMobileBoardTab,
  mobileBoardTab,
  markMode,
  markedKeys,
  handleFire,
  skipBotReplay,
  botReplay,
  displayedIncomingShots,
  activeBotReplayShot,
  shotLogOpen,
  setShotLogOpen,
  handleSendReaction,
  reactionPending,
  rematchPending,
  handleRematch,
  claimWagerPending,
  claimErrorMessage,
  handleClaimWager,
  onOpenCoupons,
  surrenderOpen,
  surrenderPending,
  handleSurrender,
  submitFleetPending,
  handleSubmitFleet,
  onCancelMatch,
  fireShotPending,
  onClearMarks,
  onToggleMarkMode,
}: BattleshipActiveViewProps) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => backToLobby()}
          className="no-select inline-flex h-10 items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-sm font-medium text-text transition-colors hover:bg-surface-subtle"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>К списку</span>
        </button>

        <div className="flex items-center gap-2">
          {match &&
          match.mode === 'pvp' &&
          (match.status === 'setup' || match.status === 'playing') ? (
            <PartnerOnlineBadge
              partnerName={match.opponentName}
              matchKey={`battleship:${match.id}`}
            />
          ) : null}
          {match && (match.status === 'setup' || match.status === 'playing') ? (
            <button
              type="button"
              disabled={matchQuery.isFetching}
              onClick={() => {
                triggerHaptic(6);
                void matchQuery.refetch();
              }}
              aria-label="Обновить состояние боя"
              title="Обновить состояние боя"
              className="no-select inline-flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-surface text-text-secondary transition-colors hover:bg-surface-subtle hover:text-text disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${matchQuery.isFetching ? 'animate-spin' : ''}`} />
            </button>
          ) : null}

          {match && match.mode !== 'pvp' && match.status === 'playing' ? (
            <button
              type="button"
              onClick={toggleBotSpeed}
              aria-label={`Скорость хода бота: ${botSpeed === '2x' ? 'ускоренная 2×' : 'обычная 1×'}`}
              aria-pressed={botSpeed === '2x'}
              title="Скорость ответа бота"
              className={`no-select inline-flex h-10 items-center justify-center rounded-xl border px-2.5 text-xs font-semibold tabular-nums transition-colors ${
                botSpeed === '2x'
                  ? 'border-accent/50 bg-accent-soft text-accent'
                  : 'border-border bg-surface text-text-secondary hover:bg-surface-subtle hover:text-text'
              }`}
            >
              {botSpeed === '2x' ? '2×' : '1×'}
            </button>
          ) : null}

          <button
            type="button"
            onClick={toggleSound}
            aria-label={soundEnabled ? 'Выключить звук' : 'Включить звук'}
            title={soundEnabled ? 'Звук включён' : 'Звук выключен'}
            className="no-select inline-flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-surface text-text-secondary transition-colors hover:bg-surface-subtle hover:text-text"
          >
            {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          </button>

          {match ? (
            <>
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface px-3 py-2 text-xs font-medium text-text-secondary">
                <span>{MODE_LABELS[match.mode]}</span>
                {match.rules === 'salvo' ? (
                  <span className="rounded bg-warning-soft px-1.5 py-0.5 text-[10px] font-semibold text-warning">
                    Залп
                  </span>
                ) : null}
              </span>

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
            </>
          ) : null}
        </div>
      </div>

      {matchQuery.isLoading ? (
        <div className="h-80 animate-pulse rounded-2xl border border-border bg-surface" />
      ) : matchQuery.isError || !match ? (
        <div className="space-y-3 rounded-2xl border border-border bg-surface p-5 text-center">
          <div className="text-sm text-expense">Матч не найден или недоступен.</div>
          <div className="flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => void matchQuery.refetch()}
              className="no-select inline-flex h-9 items-center rounded-xl border border-border bg-bg px-3.5 text-xs font-semibold text-text hover:bg-surface-subtle"
            >
              Повторить
            </button>
            <button
              type="button"
              onClick={() => backToLobby(true)}
              className="no-select inline-flex h-9 items-center rounded-xl bg-accent px-3.5 text-xs font-semibold text-accent-fg"
            >
              К списку
            </button>
          </div>
        </div>
      ) : match.status === 'setup' && !match.myBoard.ready ? (
        <BattleshipSetup
          key={match.id}
          submitting={submitFleetPending}
          serverError={actionError}
          wager={match.wager}
          cancelling={surrenderPending}
          onSubmitFleet={handleSubmitFleet}
          onCancelMatch={onCancelMatch}
        />
      ) : match.status === 'setup' && match.myBoard.ready ? (
        /* Waiting for partner to finish placing fleet */
        <div className="space-y-4">
          {actionError ? (
            <div className="rounded-xl bg-expense-soft px-3.5 py-2.5 text-xs font-medium text-expense">
              {actionError}
            </div>
          ) : null}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
            <div className="flex flex-col items-center rounded-2xl border border-border bg-surface px-5 py-8 text-center lg:col-span-5">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-soft text-accent">
                <Clock className="h-6 w-6" />
              </div>
              <h2 className="mt-3 text-base font-semibold text-text">Ваш флот готов!</h2>
              <p className="mt-1 text-sm text-text-muted">
                Ожидаем, пока {match.opponentName} расставит корабли. Бой начнётся автоматически.
              </p>
              {match.wager ? (
                <div className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-accent-soft px-3 py-1.5 text-xs font-medium text-accent">
                  <Gift className="h-3.5 w-3.5 shrink-0" />
                  <span>На кону: {match.wager}</span>
                </div>
              ) : null}
            </div>

            <div className="rounded-2xl border border-border bg-surface p-4 sm:p-5 lg:col-span-7">
              <div className="mb-3 text-sm font-semibold text-text">Ваш флот</div>
              <BattleshipBoard
                key={match.id}
                ships={match.myBoard.ships}
                footerNote={match.wager}
                ariaLabel="Ваш флот"
              />
            </div>
          </div>
        </div>
      ) : (
        /* PLAYING / FINISHED / ABANDONED */
        <div className="space-y-4">
          {/* Status / Victory Banner */}
          {match.status === 'finished' && !botReplay ? (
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
                    {(() => {
                      const bySurrender = match.didIWin
                        ? match.opponentBoard.shipsAlive > 0
                        : match.myBoard.shipsAlive > 0;
                      if (bySurrender) {
                        return match.didIWin
                          ? `${match.opponentName} сдался(ась) · на поле соперника открыт весь флот`
                          : 'Вы сдались · на поле соперника открыт весь флот';
                      }
                      return match.didIWin
                        ? `Вы победили (${match.opponentName}) за ${formatShotsCount(match.moveCount)}`
                        : `${match.opponentName} победил(а) · на поле соперника открыт весь флот`;
                    })()}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(6);
                    setSummaryOpen(true);
                  }}
                  className="no-select inline-flex h-10 items-center gap-1.5 rounded-xl border border-border bg-surface px-3.5 text-sm font-medium text-text hover:bg-surface-subtle"
                >
                  <BarChart3 className="h-4 w-4 text-accent" />
                  <span>Итоги</span>
                </button>

                {match.mode !== 'pvp' ||
                match.rematchMatchId ||
                !activePvpMatch ||
                activePvpMatch.id === match.id ? (
                  <button
                    type="button"
                    disabled={rematchPending}
                    onClick={handleRematch}
                    className="no-select inline-flex h-10 items-center gap-2 rounded-xl bg-accent px-4 text-sm font-medium text-accent-fg transition-opacity hover:opacity-95 disabled:opacity-50"
                  >
                    <RotateCcw className="h-4 w-4" />
                    <span>
                      {match.mode === 'pvp'
                        ? match.rematchMatchId
                          ? 'Принять реванш'
                          : 'Предложить реванш'
                        : 'Сыграть ещё'}
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => openMatch(activePvpMatch.id)}
                    className="no-select inline-flex h-10 items-center gap-2 rounded-xl bg-accent px-4 text-sm font-medium text-accent-fg transition-opacity hover:opacity-95"
                  >
                    <span>К текущей партии</span>
                  </button>
                )}
              </div>
            </div>
          ) : match.status === 'abandoned' ? (
            <div className="rounded-2xl border border-border bg-surface p-4 text-sm text-text-secondary">
              Матч отменён до начала боя.
            </div>
          ) : (
            <div
              className={`space-y-2.5 rounded-2xl border px-4 py-3 ${
                botReplay
                  ? 'border-warning/40 bg-warning-soft/70'
                  : match.isMyTurn
                    ? 'border-accent/40 bg-accent-soft/70'
                    : 'border-border bg-surface'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  {fireShotPending ? (
                    <Loader2 className="h-5 w-5 shrink-0 animate-spin text-accent" />
                  ) : (
                    <Crosshair
                      className={`h-5 w-5 shrink-0 ${
                        botReplay
                          ? 'text-warning'
                          : match.isMyTurn
                            ? 'text-accent'
                            : 'text-text-muted'
                      }`}
                    />
                  )}
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-text">
                      <span>
                        {fireShotPending
                          ? 'Отправляем выстрел...'
                          : botReplay
                            ? `Ответный залп (${match.opponentName})...`
                            : match.isMyTurn
                              ? 'Ваш ход — выберите клетку на поле соперника'
                              : `Ход соперника (${match.opponentName})...`}
                      </span>
                      {botReplay ? (
                        <button
                          type="button"
                          onClick={skipBotReplay}
                          className="no-select rounded-md border border-warning/40 bg-surface px-2 py-0.5 text-[11px] font-medium text-warning active:opacity-80"
                        >
                          Пропустить
                        </button>
                      ) : null}
                      {!botReplay && match.isMyTurn && match.rules === 'salvo' ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-warning-soft px-2 py-0.5 text-[11px] font-semibold text-warning tabular-nums">
                          <Zap className="h-3 w-3" />
                          Залп: {match.shotsLeftInTurn}
                        </span>
                      ) : null}
                    </div>

                    {activeBotReplayShot ? (
                      <div className="text-xs text-text-secondary">
                        Выстрел ({match.opponentName}):{' '}
                        <span className="font-semibold">
                          {formatCoord(activeBotReplayShot.x, activeBotReplayShot.y)}
                        </span>{' '}
                        · {SHOT_RESULT_TEXT[activeBotReplayShot.result]}
                      </div>
                    ) : match.lastShot ? (
                      <div className="text-xs text-text-muted">
                        Последний выстрел ({match.lastShot.by === 'me' ? 'вы' : match.opponentName}
                        ):{' '}
                        <span className="font-semibold text-text-secondary">
                          {formatCoord(match.lastShot.x, match.lastShot.y)}
                        </span>{' '}
                        · {SHOT_RESULT_TEXT[match.lastShot.result]}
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

              {/* Compact recent shots log with coordinates */}
              {match.recentShots.length > 0 && !botReplay ? (
                <div className="flex flex-wrap items-center gap-1.5 border-t border-border/60 pt-2">
                  <span className="text-[11px] text-text-muted">Ходы:</span>
                  {match.recentShots.map((s) => (
                    <span
                      key={s.seq}
                      className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium tabular-nums ${
                        s.result === 'sunk'
                          ? 'bg-expense text-white'
                          : s.result === 'hit'
                            ? 'bg-expense-soft text-expense'
                            : 'bg-surface text-text-muted'
                      }`}
                    >
                      <span>{s.by === 'me' ? 'Вы' : 'Соп.'}</span>
                      <span>{formatCoord(s.x, s.y)}</span>
                    </span>
                  ))}
                </div>
              ) : null}
            </div>
          )}

          {actionError ? (
            <div className="rounded-xl bg-expense-soft px-3.5 py-2.5 text-xs font-medium text-expense">
              {actionError}
            </div>
          ) : null}

          {/* Mobile board switcher (<1024px) — never auto-jumps; shows subtle indicator when it's your turn */}
          <div
            className="grid grid-cols-2 gap-1 rounded-xl border border-border bg-surface p-1 lg:hidden"
            role="tablist"
            aria-label="Игровое поле"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mobileBoardTab === 'opponent'}
              onClick={() => setMobileBoardTab('opponent')}
              className={`no-select flex h-10 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors ${
                mobileBoardTab === 'opponent'
                  ? 'bg-accent-soft text-accent'
                  : 'text-text-secondary hover:text-text'
              }`}
            >
              <Crosshair className="h-3.5 w-3.5" />
              <span>Соперник ({match.opponentBoard.shipsAlive})</span>
              {match.status === 'playing' &&
              match.isMyTurn &&
              !botReplay &&
              mobileBoardTab !== 'opponent' ? (
                <span aria-label="Ваш ход" className="h-2 w-2 rounded-full bg-accent" />
              ) : null}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mobileBoardTab === 'mine'}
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

          {/* Dual boards (tabbed + mini-map on mobile, side-by-side on desktop) */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <section
              className={`rounded-2xl border border-border bg-surface p-3.5 sm:p-5 ${
                mobileBoardTab === 'opponent' ? 'block' : 'hidden lg:block'
              }`}
            >
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-text">
                  Поле соперника · {match.opponentName}
                </h3>
                {match.status === 'playing' ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic(6);
                        onToggleMarkMode();
                      }}
                      aria-pressed={markMode}
                      className={`no-select inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                        markMode
                          ? 'border-warning bg-warning-soft text-warning'
                          : 'border-border bg-bg text-text-secondary hover:text-text'
                      }`}
                    >
                      <Bookmark className="h-3.5 w-3.5" />
                      <span>{markMode ? 'Пометки: вкл' : 'Пометки'}</span>
                    </button>
                    {markedKeys.size > 0 ? (
                      <button
                        type="button"
                        onClick={onClearMarks}
                        className="no-select inline-flex h-8 items-center rounded-lg border border-border bg-bg px-2 text-xs text-text-muted hover:text-text"
                      >
                        Сброс ({markedKeys.size})
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </div>

              <FleetTiersBar tiers={match.opponentBoard.fleetTiers} tone="expense" />

              <BattleshipBoard
                key={`opp-${match.id}`}
                ships={match.opponentBoard.revealedShips}
                shots={match.opponentBoard.myShots}
                interactive={
                  Boolean(botReplay) || (match.status === 'playing' && (match.isMyTurn || markMode))
                }
                allowShotClick={Boolean(botReplay)}
                disabled={fireShotPending}
                markedKeys={markedKeys}
                markMode={markMode}
                footerNote={match.wager}
                lastShotCoord={
                  match.lastShot?.by === 'me' ? { x: match.lastShot.x, y: match.lastShot.y } : null
                }
                onCellClick={handleFire}
                ariaLabel="Поле соперника"
              />

              {/* Mobile inline mini-map of my own fleet right under opponent board */}
              <div
                className={`mt-4 rounded-xl border p-3 lg:hidden ${
                  botReplay ? 'border-warning/60 bg-warning-soft/40' : 'border-border bg-bg/60'
                }`}
              >
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-semibold text-text">Мой флот (мини-карта)</span>
                  <button
                    type="button"
                    onClick={() => setMobileBoardTab('mine')}
                    className="text-xs font-medium text-accent"
                  >
                    Крупно
                  </button>
                </div>
                <BattleshipBoard
                  key={`mini-${match.id}`}
                  ships={match.myBoard.ships}
                  shots={displayedIncomingShots}
                  compact
                  lastShotCoord={
                    activeBotReplayShot
                      ? { x: activeBotReplayShot.x, y: activeBotReplayShot.y }
                      : match.lastShot?.by === 'opponent'
                        ? { x: match.lastShot.x, y: match.lastShot.y }
                        : null
                  }
                  ariaLabel="Мини-карта моего флота"
                />
              </div>
            </section>

            <section
              className={`rounded-2xl border border-border bg-surface p-3.5 sm:p-5 ${
                mobileBoardTab === 'mine' ? 'block' : 'hidden lg:block'
              }`}
            >
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-text">Мой флот</h3>
                <span className="text-xs text-text-muted tabular-nums">
                  Осталось: {match.myBoard.shipsAlive}
                </span>
              </div>

              <FleetTiersBar tiers={match.myBoard.fleetTiers} tone="accent" />

              <BattleshipBoard
                key={`mine-${match.id}`}
                ships={match.myBoard.ships}
                shots={displayedIncomingShots}
                lastShotCoord={
                  activeBotReplayShot
                    ? { x: activeBotReplayShot.x, y: activeBotReplayShot.y }
                    : match.lastShot?.by === 'opponent'
                      ? { x: match.lastShot.x, y: match.lastShot.y }
                      : null
                }
                ariaLabel="Моё поле"
              />
            </section>
          </div>

          {/* Collapsible recent shot log */}
          {(() => {
            const myManualShots = match.opponentBoard.myShots.filter((s) => !s.auto);
            const incomingManualShots = displayedIncomingShots.filter((s) => !s.auto);
            const totalManual = myManualShots.length + incomingManualShots.length;
            if (totalManual === 0) return null;
            return (
              <div className="rounded-2xl border border-border bg-surface p-3">
                <button
                  type="button"
                  aria-expanded={shotLogOpen}
                  onClick={() => setShotLogOpen((v) => !v)}
                  className="no-select flex w-full items-center justify-between text-xs font-medium text-text-secondary hover:text-text"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Crosshair className="h-3.5 w-3.5 text-accent" />
                    <span>Лог выстрелов ({totalManual})</span>
                  </span>
                  {shotLogOpen ? (
                    <ChevronUp className="h-4 w-4" />
                  ) : (
                    <ChevronDown className="h-4 w-4" />
                  )}
                </button>

                {shotLogOpen ? (
                  <div className="mt-2.5 grid grid-cols-1 gap-2 border-t border-border pt-2.5 sm:grid-cols-2">
                    <div>
                      <div className="mb-1 text-[11px] font-semibold text-text-muted">
                        Ваши последние выстрелы
                      </div>
                      {myManualShots.length === 0 ? (
                        <div className="text-[11px] text-text-muted">Пока нет выстрелов</div>
                      ) : (
                        <div className="flex flex-wrap gap-1">
                          {[...myManualShots]
                            .reverse()
                            .slice(0, 10)
                            .map((s, idx) => (
                              <span
                                key={`my-${s.x}-${s.y}-${idx}`}
                                className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold tabular-nums ${
                                  s.result === 'sunk'
                                    ? 'bg-expense text-white'
                                    : s.result === 'hit'
                                      ? 'bg-expense-soft text-expense'
                                      : 'bg-surface-subtle text-text-muted'
                                }`}
                              >
                                {formatCoord(s.x, s.y)}{' '}
                                {s.result === 'sunk'
                                  ? 'потоплен'
                                  : s.result === 'hit'
                                    ? 'ранен'
                                    : 'мимо'}
                              </span>
                            ))}
                        </div>
                      )}
                    </div>
                    <div>
                      <div className="mb-1 text-[11px] font-semibold text-text-muted">
                        Выстрелы соперника ({match.opponentName})
                      </div>
                      {incomingManualShots.length === 0 ? (
                        <div className="text-[11px] text-text-muted">Пока нет выстрелов</div>
                      ) : (
                        <div className="flex flex-wrap gap-1">
                          {[...incomingManualShots]
                            .reverse()
                            .slice(0, 10)
                            .map((s, idx) => (
                              <span
                                key={`in-${s.x}-${s.y}-${idx}`}
                                className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold tabular-nums ${
                                  s.result === 'sunk'
                                    ? 'bg-warning text-white'
                                    : s.result === 'hit'
                                      ? 'bg-warning-soft text-warning'
                                      : 'bg-surface-subtle text-text-muted'
                                }`}
                              >
                                {formatCoord(s.x, s.y)}{' '}
                                {s.result === 'sunk'
                                  ? 'потоплен'
                                  : s.result === 'hit'
                                    ? 'ранен'
                                    : 'мимо'}
                              </span>
                            ))}
                        </div>
                      )}
                    </div>
                  </div>
                ) : null}
              </div>
            );
          })()}

          {/* Quick text reactions bar in PvP */}
          {match.mode === 'pvp' && (match.status === 'playing' || match.status === 'finished') ? (
            <div className="rounded-2xl border border-border bg-surface p-3">
              <div className="mb-2 text-xs font-medium text-text-muted">Быстрые фразы</div>
              <GameReactionBar
                phrases={BATTLESHIP_QUICK_PHRASES}
                lastReaction={match.lastReaction}
                pending={reactionPending}
                onSend={(text) => handleSendReaction(text)}
              />
            </div>
          ) : null}
        </div>
      )}

      {match ? (
        <BattleshipSummaryModal
          open={summaryOpen && !botReplay}
          match={match}
          hasOtherActivePvp={Boolean(activePvpMatch && activePvpMatch.id !== match.id)}
          claimingWager={claimWagerPending}
          rematchPending={rematchPending}
          claimError={claimErrorMessage ?? actionError}
          onClose={() => setSummaryOpen(false)}
          onClaimWager={() => void handleClaimWager()}
          onOpenCoupons={() => {
            onOpenCoupons();
          }}
          onRematch={() => {
            void handleRematch();
          }}
          onOpenActivePvp={() => {
            if (activePvpMatch) openMatch(activePvpMatch.id, true);
          }}
        />
      ) : null}

      <ConfirmDialog
        open={surrenderOpen}
        onOpenChange={setSurrenderOpen}
        title={match?.status === 'playing' ? 'Сдаться в этой партии?' : 'Отменить матч?'}
        description={
          match?.status === 'playing'
            ? 'Сопернику будет засчитана победа.'
            : 'Матч будет отменён без записи результата.'
        }
        confirmLabel={match?.status === 'playing' ? 'Сдаться' : 'Отменить матч'}
        danger
        pending={surrenderPending}
        error={actionError}
        onConfirm={handleSurrender}
      />
    </div>
  );
}
