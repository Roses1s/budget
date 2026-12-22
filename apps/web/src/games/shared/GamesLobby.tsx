import { pluralizeRu, type GameNudgeResponse, type GameSlug } from '@budget/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Award,
  BellRing,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  Dices,
  Flame,
  Gift,
  Play,
  Trophy,
  X,
} from 'lucide-react';
import { lazy, Suspense, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useGamesAttentionQuery } from '../../hooks/useGamesAttention';
import { useGamesOverviewQuery } from '../../hooks/useGamesOverview';
import { apiFetch } from '../../lib/api';
import { formatDurationShort, formatRelativeAgo } from '../../lib/date';
import { triggerHaptic } from '../../lib/haptics';
import { GAME_MODULES } from '../registry';

const GamesStatsOverlay = lazy(() => import('./GamesStatsOverlay'));
const GamesRouletteOverlay = lazy(() => import('./GamesRouletteOverlay'));

interface GamesLobbyProps {
  compactHeading?: boolean;
}

interface LobbyFeedback {
  tone: 'ok' | 'info' | 'error';
  text: string;
  showCouponsLink?: boolean;
}

const PENDING_COLLAPSED_LIMIT = 4;
const WAITING_COLLAPSED_LIMIT = 3;

function OverlayLoadingFallback({ label }: { label: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-0 z-[70] grid place-items-center p-4 backdrop-blur-[2px]"
      style={{ backgroundColor: 'var(--scrim)' }}
    >
      <div className="flex items-center gap-3 rounded-2xl border border-border bg-surface px-4 py-3 text-sm font-medium text-text shadow-xl">
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-accent/30 border-t-accent" />
        <span>{label}</span>
      </div>
    </div>
  );
}

/**
 * Единое лобби мини-игр (используется и на `/games`, и во вкладке «Вместе → Игры»):
 * незабранные призы, «Ждут твоего хода», «Ждёте партнёра» с напоминанием,
 * общий счёт пары (с переходом к статистике/достижениям), рулетка и каталог 4 игр.
 */
export function GamesLobby({ compactHeading = false }: GamesLobbyProps) {
  const queryClient = useQueryClient();
  const attentionQuery = useGamesAttentionQuery(true);
  const overviewQuery = useGamesOverviewQuery();

  const [showAllPending, setShowAllPending] = useState(false);
  const [showAllWaiting, setShowAllWaiting] = useState(false);
  const [statsOpen, setStatsOpen] = useState(false);
  const [hasOpenedStats, setHasOpenedStats] = useState(false);
  const [rouletteOpen, setRouletteOpen] = useState(false);
  const [hasOpenedRoulette, setHasOpenedRoulette] = useState(false);
  const [claimingMatchId, setClaimingMatchId] = useState<string | null>(null);
  const [nudgingMatchId, setNudgingMatchId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<LobbyFeedback | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const openStats = () => {
    setHasOpenedStats(true);
    setStatsOpen(true);
  };
  const openRoulette = () => {
    setHasOpenedRoulette(true);
    setRouletteOpen(true);
  };
  const hasRelativeTimers =
    (attentionQuery.data?.pendingItems.length ?? 0) > 0 ||
    (attentionQuery.data?.waitingItems.length ?? 0) > 0 ||
    (attentionQuery.data?.unclaimedPrizes.length ?? 0) > 0;

  useEffect(() => {
    if (!hasRelativeTimers) return;
    const tick = () => {
      if (document.visibilityState === 'visible') {
        setNowMs(Date.now());
      }
    };
    const timer = window.setInterval(tick, 60_000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [hasRelativeTimers]);

  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => setFeedback(null), 5000);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  const claimPrizeMut = useMutation({
    mutationFn: ({ gameId, matchId }: { gameId: GameSlug; matchId: string }) =>
      apiFetch<{ couponId?: string }>(`/api/games/${gameId}/matches/${matchId}/claim-wager`, {
        method: 'POST',
      }),
    onMutate: ({ matchId }) => {
      setClaimingMatchId(matchId);
    },
    onSuccess: () => {
      triggerHaptic(16);
      setFeedback({
        tone: 'ok',
        text: 'Купон добавлен в «Мы вдвоём».',
        showCouponsLink: true,
      });
      void queryClient.invalidateQueries({ queryKey: ['games'] });
      void queryClient.invalidateQueries({ queryKey: ['together'] });
    },
    onError: (err) => {
      setFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Не удалось забрать купон',
      });
    },
    onSettled: () => {
      setClaimingMatchId(null);
    },
  });

  const nudgeMut = useMutation({
    mutationFn: ({ gameId, matchId }: { gameId: GameSlug; matchId: string }) =>
      apiFetch<GameNudgeResponse>(`/api/games/${gameId}/matches/${matchId}/nudge`, {
        method: 'POST',
      }),
    onMutate: ({ matchId }) => {
      setNudgingMatchId(matchId);
    },
    onSuccess: (res) => {
      if (res.sent) {
        triggerHaptic(12);
        setFeedback({ tone: 'ok', text: 'Напоминание отправлено партнёру.' });
      } else if (res.reason === 'quiet_hours') {
        setFeedback({
          tone: 'info',
          text: 'Сейчас тихие часы (21:00–09:00 МСК) — push не отправлен.',
        });
      } else if (res.reason === 'partner_online') {
        setFeedback({
          tone: 'info',
          text: 'Партнёр сейчас в приложении — напоминание не требуется.',
        });
      } else if (res.reason === 'partner_muted') {
        setFeedback({
          tone: 'info',
          text: 'У партнёра отключены push-уведомления об играх.',
        });
      } else if (res.reason === 'no_subscription') {
        setFeedback({
          tone: 'info',
          text: 'У партнёра нет активной push-подписки на устройствах.',
        });
      } else {
        setFeedback({
          tone: 'info',
          text: 'Push-уведомления на сервере не настроены — напоминание не отправлено.',
        });
      }
      setNowMs(Date.now());
      void queryClient.invalidateQueries({ queryKey: ['games', 'attention'] });
    },
    onError: (err) => {
      setFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Не удалось отправить напоминание',
      });
      setNowMs(Date.now());
      void queryClient.invalidateQueries({ queryKey: ['games', 'attention'] });
    },
    onSettled: () => {
      setNudgingMatchId(null);
    },
  });

  const byGameBadge = attentionQuery.data?.byGame;
  const pendingItems = attentionQuery.data?.pendingItems ?? [];
  const waitingItems = attentionQuery.data?.waitingItems ?? [];
  const unclaimedPrizes = attentionQuery.data?.unclaimedPrizes ?? [];
  const overview = overviewQuery.data;

  const visiblePending = showAllPending
    ? pendingItems
    : pendingItems.slice(0, PENDING_COLLAPSED_LIMIT);
  const visibleWaiting = showAllWaiting
    ? waitingItems
    : waitingItems.slice(0, WAITING_COLLAPSED_LIMIT);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <div className="min-w-0">
          {compactHeading ? (
            <h2 className="text-sm font-semibold text-text">Мини-игры для двоих</h2>
          ) : (
            <h1 className="text-lg font-semibold text-text">Мини-игры</h1>
          )}
          <p className="text-xs text-text-muted">Играйте друг с другом онлайн или против бота</p>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              triggerHaptic(8);
              openRoulette();
            }}
            className="no-select inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-xs font-medium text-text transition-colors hover:border-accent active:scale-95"
          >
            <Dices className="h-3.5 w-3.5 text-accent" />
            <span>Рулетка</span>
          </button>
          <button
            type="button"
            onClick={() => {
              triggerHaptic(8);
              openStats();
            }}
            className="no-select inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-xs font-medium text-text transition-colors hover:border-accent active:scale-95"
          >
            <Award className="h-3.5 w-3.5 text-accent" />
            <span>Статистика</span>
          </button>
        </div>
      </div>

      {/* Query error banner */}
      {attentionQuery.isError || overviewQuery.isError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-expense/35 bg-expense-soft/45 px-3 py-2 text-xs text-expense"
        >
          <span>Не удалось загрузить активные партии или счёт.</span>
          <button
            type="button"
            disabled={attentionQuery.isFetching || overviewQuery.isFetching}
            onClick={() => {
              triggerHaptic(6);
              if (attentionQuery.isError) void attentionQuery.refetch();
              if (overviewQuery.isError) void overviewQuery.refetch();
            }}
            className="no-select rounded-lg border border-expense/35 bg-surface px-2.5 py-1 font-semibold text-expense hover:bg-surface-subtle disabled:opacity-50"
          >
            Повторить
          </button>
        </div>
      ) : null}

      {/* Inline feedback banner */}
      {feedback ? (
        <div
          role="status"
          className={`animate-fade-in flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
            feedback.tone === 'ok'
              ? 'border-income/35 bg-income-soft/45 text-text'
              : feedback.tone === 'error'
                ? 'border-expense/35 bg-expense-soft/45 text-expense'
                : 'border-accent/35 bg-accent-soft/40 text-text'
          }`}
        >
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
            {feedback.tone === 'ok' ? <Check className="h-3.5 w-3.5 shrink-0 text-income" /> : null}
            <span>{feedback.text}</span>
            {feedback.showCouponsLink ? (
              <Link
                to="/together?tab=coupons"
                className="font-semibold text-accent hover:underline"
              >
                К купонам →
              </Link>
            ) : null}
          </div>
          <button
            type="button"
            aria-label="Закрыть уведомление"
            onClick={() => setFeedback(null)}
            className="no-select shrink-0 rounded-lg p-1 text-text-muted hover:text-text"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : null}

      {/* Unclaimed wager prizes */}
      {unclaimedPrizes.length > 0 ? (
        <section className="space-y-2 rounded-2xl border border-warning/45 bg-warning-soft/35 p-3.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-text">
            <Gift className="h-3.5 w-3.5 text-warning" />
            <span>Незабранные призы ({unclaimedPrizes.length})</span>
          </div>
          <div className="space-y-1.5">
            {unclaimedPrizes.map((prize) => {
              const busy = claimingMatchId === prize.matchId;
              return (
                <div
                  key={prize.matchId}
                  className="flex items-center justify-between gap-2.5 rounded-xl border border-border bg-surface px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold text-text">«{prize.wager}»</div>
                    <div className="mt-0.5 truncate text-[11px] text-text-muted">
                      {prize.gameTitle} · {formatRelativeAgo(prize.finishedAt, nowMs)}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={busy || claimPrizeMut.isPending}
                    onClick={() =>
                      claimPrizeMut.mutate({ gameId: prize.gameId, matchId: prize.matchId })
                    }
                    className="no-select inline-flex shrink-0 items-center gap-1 rounded-lg bg-accent px-2.5 py-1.5 text-[11px] font-semibold text-accent-fg active:scale-95 disabled:opacity-60"
                  >
                    <Gift className="h-3 w-3" />
                    <span>{busy ? 'Создаём…' : 'Забрать купон'}</span>
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      {/* Waiting for your turn quick-jump strip */}
      {pendingItems.length > 0 ? (
        <section className="space-y-2 rounded-2xl border border-accent/35 bg-accent-soft/35 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-text">
              Ждут твоего хода ({pendingItems.length})
            </span>
          </div>
          <div className="space-y-1.5">
            {visiblePending.map((item) => (
              <Link
                key={item.matchId}
                to={`/games/${item.gameId}?match=${item.matchId}`}
                onClick={() => triggerHaptic(8)}
                className="no-select flex items-center justify-between gap-3 rounded-xl border border-border bg-surface px-3 py-2.5 transition-colors hover:border-accent"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-text">
                    <span className="truncate">{item.gameTitle}</span>
                    <span className="shrink-0 font-normal text-text-muted">
                      · {item.opponentName ?? 'Бот'}
                    </span>
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px]">
                    <span className="text-accent">{item.actionLabel}</span>
                    <span className="text-text-muted">
                      · {formatRelativeAgo(item.updatedAt, nowMs)}
                    </span>
                  </div>
                  {item.wager ? (
                    <div className="mt-0.5 flex items-center gap-1 text-[11px] text-text-secondary">
                      <Gift className="h-3 w-3 shrink-0 text-accent" />
                      <span className="truncate">{item.wager}</span>
                    </div>
                  ) : null}
                </div>
                <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-accent px-2.5 py-1 text-[11px] font-semibold text-accent-fg">
                  <Play className="h-3 w-3" />
                  <span>Ход</span>
                </span>
              </Link>
            ))}
          </div>
          {pendingItems.length > PENDING_COLLAPSED_LIMIT ? (
            <button
              type="button"
              onClick={() => setShowAllPending((v) => !v)}
              className="no-select flex w-full items-center justify-center gap-1 rounded-lg py-1 text-[11px] font-semibold text-accent hover:bg-surface/60"
            >
              {showAllPending ? (
                <>
                  <ChevronUp className="h-3.5 w-3.5" />
                  <span>Свернуть</span>
                </>
              ) : (
                <>
                  <ChevronDown className="h-3.5 w-3.5" />
                  <span>Показать все ({pendingItems.length})</span>
                </>
              )}
            </button>
          ) : null}
        </section>
      ) : null}

      {/* Waiting for partner strip with nudge button */}
      {waitingItems.length > 0 ? (
        <section className="space-y-2 rounded-2xl border border-border bg-surface p-3.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-text-secondary">
            <Clock className="h-3.5 w-3.5 text-text-muted" />
            <span>Ждёте партнёра ({waitingItems.length})</span>
          </div>
          <div className="space-y-1.5">
            {visibleWaiting.map((item) => {
              const remainingMs = item.nextNudgeAt !== null ? item.nextNudgeAt - nowMs : 0;
              const onCooldown = remainingMs > 0;
              const busy = nudgingMatchId === item.matchId;
              return (
                <div
                  key={item.matchId}
                  className="flex items-center justify-between gap-2.5 rounded-xl border border-border bg-bg px-3 py-2"
                >
                  <Link
                    to={`/games/${item.gameId}?match=${item.matchId}`}
                    onClick={() => triggerHaptic(6)}
                    className="no-select min-w-0 flex-1"
                  >
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-text">
                      <span className="truncate">{item.gameTitle}</span>
                      <span className="shrink-0 font-normal text-text-muted">
                        · {item.opponentName}
                      </span>
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[11px] text-text-muted">
                      <span>{item.statusLabel}</span>
                      <span>· {formatRelativeAgo(item.updatedAt, nowMs)}</span>
                    </div>
                    {item.wager ? (
                      <div className="mt-0.5 flex items-center gap-1 text-[11px] text-text-secondary">
                        <Gift className="h-3 w-3 shrink-0 text-accent" />
                        <span className="truncate">{item.wager}</span>
                      </div>
                    ) : null}
                  </Link>

                  <button
                    type="button"
                    disabled={onCooldown || busy || nudgeMut.isPending}
                    onClick={() => nudgeMut.mutate({ gameId: item.gameId, matchId: item.matchId })}
                    aria-label={
                      onCooldown
                        ? `Напомнить снова через ${formatDurationShort(remainingMs)}`
                        : `Напомнить ${item.opponentName} о ходе`
                    }
                    className={`no-select inline-flex shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors active:scale-95 disabled:opacity-60 ${
                      onCooldown
                        ? 'border-border bg-surface text-text-muted'
                        : 'border-border bg-surface text-text hover:border-accent hover:text-accent'
                    }`}
                  >
                    <BellRing className="h-3 w-3" />
                    <span>
                      {busy
                        ? 'Отправка…'
                        : onCooldown
                          ? `Через ${formatDurationShort(remainingMs)}`
                          : 'Напомнить'}
                    </span>
                  </button>
                </div>
              );
            })}
          </div>
          {waitingItems.length > WAITING_COLLAPSED_LIMIT ? (
            <button
              type="button"
              onClick={() => setShowAllWaiting((v) => !v)}
              className="no-select flex w-full items-center justify-center gap-1 rounded-lg py-1 text-[11px] font-semibold text-text-secondary hover:bg-bg"
            >
              {showAllWaiting ? (
                <>
                  <ChevronUp className="h-3.5 w-3.5" />
                  <span>Свернуть</span>
                </>
              ) : (
                <>
                  <ChevronDown className="h-3.5 w-3.5" />
                  <span>Показать все ({waitingItems.length})</span>
                </>
              )}
            </button>
          ) : null}
        </section>
      ) : null}

      {/* Overall Pair Scoreboard */}
      {overview && overview.allTime.total > 0
        ? (() => {
            const allComp =
              overview.allTime.myWins + overview.allTime.partnerWins + overview.allTime.draws;
            const monthComp =
              overview.thisMonth.myWins + overview.thisMonth.partnerWins + overview.thisMonth.draws;
            const allSyncOnly = allComp === 0;
            const monthSyncOnly = monthComp === 0 && overview.thisMonth.total > 0;
            return (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(8);
                  openStats();
                }}
                className="no-select group block w-full rounded-2xl border border-border bg-surface p-4 text-left transition-colors hover:border-accent"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-accent-soft text-accent">
                      <Trophy className="h-4 w-4" />
                    </span>
                    <div>
                      <div className="text-xs font-semibold text-text">
                        {allSyncOnly
                          ? `Игры вдвоём (${overview.myName} и ${overview.partnerName ?? 'Партнёр'})`
                          : `Общий счёт (${overview.myName} : ${overview.partnerName ?? 'Партнёр'})`}
                      </div>
                      <div className="text-[11px] text-text-muted">
                        {monthSyncOnly
                          ? `За месяц: ${overview.thisMonth.total} ${pluralizeRu(overview.thisMonth.total, 'блиц', 'блица', 'блицев')}`
                          : allSyncOnly
                            ? 'Только блицы на совпадение'
                            : `За месяц: ${overview.thisMonth.myWins} : ${overview.thisMonth.partnerWins}${overview.thisMonth.draws > 0 ? ` · ничьих ${overview.thisMonth.draws}` : ''}`}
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
                    <span
                      className={`font-bold tabular-nums text-text ${allSyncOnly ? 'text-sm' : 'text-xl'}`}
                    >
                      {allSyncOnly
                        ? `${overview.allTime.total} ${pluralizeRu(overview.allTime.total, 'блиц', 'блица', 'блицев')}`
                        : `${overview.allTime.myWins} : ${overview.allTime.partnerWins}`}
                    </span>
                    <ChevronRight className="h-4 w-4 text-text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-text" />
                  </div>
                </div>
                <div className="mt-2 text-[11px] font-medium text-accent">
                  История, Кубок месяца и достижения →
                </div>
              </button>
            );
          })()
        : null}

      {/* All 4 games grid */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {GAME_MODULES.map((game) => {
          const Icon = game.icon;
          const slug = game.id;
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
                        {perGame.myWins + perGame.partnerWins + perGame.draws > 0
                          ? `${perGame.myWins}:${perGame.partnerWins}`
                          : `${perGame.totalFinished} ${pluralizeRu(perGame.totalFinished, 'блиц', 'блица', 'блицев')}`}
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

      {hasOpenedStats ? (
        <Suspense fallback={<OverlayLoadingFallback label="Открываем статистику…" />}>
          <GamesStatsOverlay open={statsOpen} onOpenChange={setStatsOpen} />
        </Suspense>
      ) : null}

      {hasOpenedRoulette ? (
        <Suspense fallback={<OverlayLoadingFallback label="Открываем рулетку…" />}>
          <GamesRouletteOverlay open={rouletteOpen} onOpenChange={setRouletteOpen} />
        </Suspense>
      ) : null}
    </div>
  );
}
