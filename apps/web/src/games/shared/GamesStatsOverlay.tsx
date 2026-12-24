import {
  currentMoscowDate,
  GAME_SHORT_TITLES,
  pluralizeRu,
  type GameAchievementId,
  type GamesHistoryResponse,
  type GameSlug,
} from '@budget/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import {
  Award,
  Check,
  ChevronRight,
  Compass,
  Crosshair,
  Crown,
  Flame,
  Gift,
  HeartHandshake,
  History,
  Lock,
  Moon,
  Sparkles,
  Swords,
  Trophy,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AdaptiveOverlay } from '../../components/AdaptiveOverlay';
import { apiFetch } from '../../lib/api';
import { formatRelativeAgo, formatRuMonthTitle, formatRuShortDate } from '../../lib/date';
import { triggerHaptic } from '../../lib/haptics';
import { dismissTopHistoryOverlay } from '../../lib/historyOverlayStack';
import { GAME_MODULES, getGameModule } from '../registry';

interface GamesStatsOverlayProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

type StatsTab = 'history' | 'cups' | 'achievements';

const ACHIEVEMENT_ICONS: Record<GameAchievementId, LucideIcon> = {
  first_match: Swords,
  first_coupon: Gift,
  all_games: Compass,
  streak_3: Flame,
  streak_5: Zap,
  ten_wins: Crown,
  telepaths: HeartHandshake,
  sniper: Crosshair,
  uno_master: Sparkles,
  strategist: Award,
  night_owl: Moon,
  generous_wager: Trophy,
};

const HISTORY_PAGE_SIZE = 20;
const HISTORY_MAX_LIMIT = 200;

function formatUnlockDate(ts: number): string {
  return formatRuShortDate(currentMoscowDate(ts));
}

export function GamesStatsOverlay({ open, onOpenChange }: GamesStatsOverlayProps) {
  const navigate = useNavigate();
  const [tab, setTab] = useState<StatsTab>('history');
  const [filterGame, setFilterGame] = useState<GameSlug | 'all'>('all');
  const [wagerOnly, setWagerOnly] = useState(false);
  const [limit, setLimit] = useState(HISTORY_PAGE_SIZE);

  const historyQuery = useQuery({
    queryKey: ['games', 'history', filterGame, wagerOnly, limit],
    queryFn: () => {
      const params = new URLSearchParams();
      if (filterGame !== 'all') params.set('game', filterGame);
      if (wagerOnly) params.set('wagerOnly', '1');
      if (limit !== HISTORY_PAGE_SIZE) params.set('limit', String(limit));
      const qs = params.toString();
      return apiFetch<GamesHistoryResponse>(`/api/games/history${qs ? `?${qs}` : ''}`);
    },
    enabled: open,
    placeholderData: keepPreviousData,
    staleTime: 20_000,
  });

  const data = historyQuery.data;
  const unlockedCount = data?.unlockedCount ?? 0;
  const totalAchievements = data?.achievements.length ?? 12;

  return (
    <AdaptiveOverlay
      open={open}
      onOpenChange={onOpenChange}
      title="Статистика и награды"
      description="История партий вдвоём, Кубок месяца и достижения пары"
    >
      <div className="space-y-4">
        {/* Tabs */}
        <div
          className="grid grid-cols-3 gap-1 rounded-xl border border-border bg-bg p-1"
          role="tablist"
          aria-label="Раздел статистики и наград"
        >
          {(
            [
              { id: 'history', label: 'История', icon: History },
              { id: 'cups', label: 'Кубок', icon: Trophy },
              {
                id: 'achievements',
                label: `Награды ${unlockedCount}/${totalAchievements}`,
                icon: Award,
              },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  triggerHaptic(6);
                  setTab(item.id);
                }}
                className={`no-select inline-flex min-h-[36px] items-center justify-center gap-1 rounded-lg px-2 text-[11px] font-semibold transition-colors ${
                  active
                    ? 'bg-surface text-text shadow-sm'
                    : 'text-text-muted hover:text-text-secondary'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>

        {historyQuery.isError ? (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-expense/30 bg-expense-soft/40 p-3 text-xs text-expense">
            <span>Не удалось обновить статистику.</span>
            <button
              type="button"
              onClick={() => void historyQuery.refetch()}
              className="no-select shrink-0 rounded-lg border border-expense/40 bg-surface px-2.5 py-1 text-[11px] font-semibold text-expense hover:bg-expense-soft"
            >
              Повторить
            </button>
          </div>
        ) : null}

        {historyQuery.isLoading && !data ? (
          <div className="space-y-2">
            <div className="h-14 animate-pulse rounded-xl bg-surface-subtle" />
            <div className="h-14 animate-pulse rounded-xl bg-surface-subtle" />
            <div className="h-14 animate-pulse rounded-xl bg-surface-subtle" />
          </div>
        ) : !data ? null : tab === 'history' ? (
          <div className="space-y-3">
            {/* Filters */}
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(5);
                  setFilterGame('all');
                  setLimit(HISTORY_PAGE_SIZE);
                }}
                className={`no-select rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  filterGame === 'all'
                    ? 'border-accent bg-accent-soft text-accent'
                    : 'border-border bg-bg text-text-muted hover:text-text'
                }`}
              >
                Все игры
              </button>
              {GAME_MODULES.map((g) => {
                const active = filterGame === g.id;
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => {
                      triggerHaptic(5);
                      setFilterGame(active ? 'all' : g.id);
                      setLimit(HISTORY_PAGE_SIZE);
                    }}
                    className={`no-select rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      active
                        ? 'border-accent bg-accent-soft text-accent'
                        : 'border-border bg-bg text-text-muted hover:text-text'
                    }`}
                  >
                    {GAME_SHORT_TITLES[g.id] ?? g.title}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(5);
                  setWagerOnly((v) => !v);
                  setLimit(HISTORY_PAGE_SIZE);
                }}
                className={`no-select inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  wagerOnly
                    ? 'border-accent bg-accent-soft text-accent'
                    : 'border-border bg-bg text-text-muted hover:text-text'
                }`}
              >
                <Gift className="h-3 w-3" />
                <span>На желание</span>
              </button>
            </div>

            {data.recent.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border p-5 text-center text-xs text-text-muted">
                {filterGame !== 'all' || wagerOnly
                  ? 'По выбранным фильтрам завершённых партий вдвоём пока нет.'
                  : 'Завершённых партий вдвоём пока нет — сыграйте первую!'}
              </div>
            ) : (
              <div
                className={`space-y-1.5 transition-opacity ${
                  historyQuery.isFetching && historyQuery.isPlaceholderData ? 'opacity-60' : ''
                }`}
              >
                {data.recent.map((item) => {
                  const mod = getGameModule(item.gameId);
                  const Icon = mod?.icon ?? Trophy;
                  const badgeClass =
                    item.outcome === 'win'
                      ? 'bg-income-soft text-income'
                      : item.outcome === 'lose'
                        ? 'bg-expense-soft text-expense'
                        : item.outcome === 'sync'
                          ? 'bg-accent-soft text-accent'
                          : 'bg-surface-subtle text-text-secondary';
                  const outcomeLabel =
                    item.outcome === 'win'
                      ? 'Победа'
                      : item.outcome === 'lose'
                        ? `Победил(а) ${item.winnerName ?? item.opponentName}`
                        : item.outcome === 'sync'
                          ? 'Совпадение'
                          : 'Ничья';
                  const target = `/games/${item.gameId}?match=${encodeURIComponent(item.matchId)}`;
                  return (
                    <button
                      key={item.matchId}
                      type="button"
                      onClick={() => {
                        triggerHaptic(6);
                        if (!dismissTopHistoryOverlay(() => navigate(target))) {
                          onOpenChange(false);
                          navigate(target);
                        }
                      }}
                      className="no-select flex w-full items-center justify-between gap-2.5 rounded-xl border border-border bg-bg px-3 py-2.5 text-left transition-colors hover:border-accent"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white"
                          style={{ backgroundColor: mod?.accentColor ?? '#6366f1' }}
                        >
                          <Icon className="h-4 w-4" />
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate text-xs font-semibold text-text">
                              {GAME_SHORT_TITLES[item.gameId] ?? item.gameTitle}
                            </span>
                            <span
                              className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${badgeClass}`}
                            >
                              {outcomeLabel}
                            </span>
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-text-muted">
                            <span>{formatRelativeAgo(item.finishedAt)}</span>
                            {item.summary ? <span>· {item.summary}</span> : null}
                          </div>
                          {item.wager ? (
                            <div className="mt-0.5 flex items-center gap-1 text-[11px] text-accent">
                              <Gift className="h-3 w-3 shrink-0" />
                              <span className="truncate">{item.wager}</span>
                              {item.wagerClaimed ? (
                                <Check className="h-3 w-3 shrink-0 text-income" />
                              ) : null}
                            </div>
                          ) : null}
                        </div>
                      </div>
                      <ChevronRight className="h-4 w-4 shrink-0 text-text-muted" />
                    </button>
                  );
                })}
                {data.totalFiltered > data.recent.length ? (
                  <div className="flex flex-col items-center gap-1.5 pt-1">
                    <p className="text-[11px] text-text-muted">
                      Показаны {data.recent.length} из {data.totalFiltered}
                    </p>
                    {limit < HISTORY_MAX_LIMIT ? (
                      <button
                        type="button"
                        disabled={historyQuery.isFetching}
                        onClick={() => {
                          triggerHaptic(6);
                          setLimit((prev) => Math.min(HISTORY_MAX_LIMIT, prev + HISTORY_PAGE_SIZE));
                        }}
                        className="no-select rounded-lg border border-border bg-bg px-3 py-1.5 text-[11px] font-semibold text-accent hover:border-accent disabled:opacity-50"
                      >
                        {historyQuery.isFetching ? 'Загружаем…' : 'Показать ещё'}
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </div>
            )}
          </div>
        ) : tab === 'cups' ? (
          <div className="space-y-4">
            {/* Records grid */}
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-xl border border-border bg-bg p-3">
                <div className="flex items-center gap-1.5 text-[11px] text-text-muted">
                  <Flame className="h-3.5 w-3.5 text-warning" />
                  <span>Лучшая серия</span>
                </div>
                <div className="mt-1 text-sm font-bold text-text">
                  {data.records.bestStreak
                    ? `${data.records.bestStreak.name} ×${data.records.bestStreak.count}`
                    : '—'}
                </div>
              </div>
              <div className="rounded-xl border border-border bg-bg p-3">
                <div className="flex items-center gap-1.5 text-[11px] text-text-muted">
                  <Gift className="h-3.5 w-3.5 text-accent" />
                  <span>Купонов забрано</span>
                </div>
                <div className="mt-1 text-sm font-bold tabular-nums text-text">
                  {data.records.couponsClaimed}
                </div>
              </div>
              <div className="rounded-xl border border-border bg-bg p-3">
                <div className="flex items-center gap-1.5 text-[11px] text-text-muted">
                  <Sparkles className="h-3.5 w-3.5 text-accent" />
                  <span>Партий на желание</span>
                </div>
                <div className="mt-1 text-sm font-bold tabular-nums text-text">
                  {data.records.wagerMatches}
                </div>
              </div>
              <div className="rounded-xl border border-border bg-bg p-3">
                <div className="flex items-center gap-1.5 text-[11px] text-text-muted">
                  <HeartHandshake className="h-3.5 w-3.5 text-rose-500" />
                  <span>Блиц-совпадения</span>
                </div>
                <div className="mt-1 text-sm font-bold tabular-nums text-text">
                  {data.records.quizAvgSyncPercent !== null
                    ? `${data.records.quizAvgSyncPercent}%`
                    : '—'}
                </div>
              </div>
            </div>

            {/* Leaders by game */}
            <div className="space-y-2">
              <h4 className="text-xs font-semibold text-text">Лидер по играм</h4>
              <div className="space-y-1.5">
                {data.records.leadersByGame.map((g) => {
                  const mod = getGameModule(g.gameId);
                  const Icon = mod?.icon ?? Trophy;
                  const decisive = g.myWins + g.partnerWins;
                  const myPct = decisive > 0 ? Math.round((g.myWins / decisive) * 100) : 50;
                  return (
                    <div
                      key={g.gameId}
                      className="rounded-xl border border-border bg-bg px-3 py-2.5"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <div className="flex min-w-0 items-center gap-2">
                          <Icon
                            className="h-4 w-4 shrink-0"
                            style={{ color: mod?.accentColor ?? 'currentColor' }}
                          />
                          <span className="truncate font-semibold text-text">
                            {GAME_SHORT_TITLES[g.gameId] ?? g.gameTitle}
                          </span>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          {g.leader === 'tie' ? (
                            <span className="text-[11px] text-text-muted">Поровну</span>
                          ) : g.leaderName ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-accent">
                              <Crown className="h-3 w-3" />
                              {g.leaderName}
                            </span>
                          ) : g.total > 0 ? (
                            <span className="text-[11px] text-text-muted">Блицы</span>
                          ) : (
                            <span className="text-[11px] text-text-muted">Нет партий</span>
                          )}
                          {g.leader !== null ? (
                            <span className="font-bold tabular-nums text-text">
                              {g.myWins}:{g.partnerWins}
                            </span>
                          ) : g.total > 0 ? (
                            <span className="text-[11px] font-semibold tabular-nums text-text">
                              {g.total} {pluralizeRu(g.total, 'блиц', 'блица', 'блицев')}
                            </span>
                          ) : null}
                        </div>
                      </div>
                      {decisive > 0 ? (
                        <div className="mt-1.5 flex h-1.5 overflow-hidden rounded-full bg-surface-subtle">
                          <div
                            className="h-full transition-all"
                            style={{
                              width: `${myPct}%`,
                              backgroundColor: mod?.accentColor ?? '#6366f1',
                            }}
                          />
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Monthly cups archive */}
            <div className="space-y-2">
              <h4 className="text-xs font-semibold text-text">Кубок месяца</h4>
              {data.monthlyCups.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border p-4 text-center text-xs text-text-muted">
                  Архив появится после первой завершённой партии вдвоём.
                </div>
              ) : (
                <div className="space-y-1.5">
                  {data.monthlyCups.map((cup) => (
                    <div
                      key={cup.month}
                      className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-xs ${
                        cup.isCurrentMonth
                          ? 'border-accent/40 bg-accent-soft/30'
                          : 'border-border bg-bg'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 font-semibold text-text">
                          <span>{formatRuMonthTitle(cup.month)}</span>
                          {cup.isCurrentMonth ? (
                            <span className="rounded-md bg-accent/15 px-1.5 py-0.5 text-[10px] font-semibold text-accent">
                              Идёт
                            </span>
                          ) : null}
                        </div>
                        <div className="mt-0.5 flex items-center gap-1 text-[11px] text-text-muted">
                          {cup.leader === null ? (
                            <span>Только блицы</span>
                          ) : cup.leader === 'tie' ? (
                            <span>Ничья</span>
                          ) : (
                            <>
                              <Trophy className="h-3 w-3 text-warning" />
                              <span>
                                {cup.isCurrentMonth ? 'Лидирует' : 'Чемпион'}: {cup.leaderName}
                              </span>
                            </>
                          )}
                          {cup.draws > 0 ? <span>· ничьих {cup.draws}</span> : null}
                        </div>
                      </div>
                      <span
                        className={`shrink-0 font-bold tabular-nums text-text ${cup.leader === null ? 'text-xs' : 'text-sm'}`}
                      >
                        {cup.leader === null
                          ? `${cup.total} ${pluralizeRu(cup.total, 'блиц', 'блица', 'блицев')}`
                          : `${cup.myWins} : ${cup.partnerWins}`}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : (
          /* Achievements */
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {data.achievements.map((ach) => {
              const Icon = ACHIEVEMENT_ICONS[ach.id];
              const pct =
                ach.target > 0 ? Math.min(100, Math.round((ach.progress / ach.target) * 100)) : 0;
              return (
                <div
                  key={ach.id}
                  className={`rounded-xl border p-3 transition-colors ${
                    ach.unlocked
                      ? 'border-accent/40 bg-accent-soft/25'
                      : 'border-border bg-bg opacity-80'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <span
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                        ach.unlocked
                          ? 'bg-accent text-accent-fg'
                          : 'bg-surface-subtle text-text-muted'
                      }`}
                    >
                      {ach.unlocked ? <Icon className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-semibold text-text">{ach.title}</div>
                      <p className="mt-0.5 text-[11px] leading-snug text-text-muted">
                        {ach.description}
                      </p>
                      {ach.unlocked ? (
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 text-[10px] font-medium text-accent">
                          {ach.holderName ? <span>{ach.holderName}</span> : <span>Открыто</span>}
                          {ach.unlockedAt ? (
                            <span className="text-text-muted">
                              · {formatUnlockDate(ach.unlockedAt)}
                            </span>
                          ) : null}
                        </div>
                      ) : ach.target > 1 ? (
                        <div className="mt-2 space-y-1">
                          <div className="h-1.5 overflow-hidden rounded-full bg-surface-subtle">
                            <div
                              className="h-full rounded-full bg-accent/65 transition-all"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <div className="text-[10px] tabular-nums text-text-muted">
                            {ach.progress} / {ach.target}
                            {ach.id === 'sniper' ? '%' : ''}
                          </div>
                        </div>
                      ) : null}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </AdaptiveOverlay>
  );
}

export default GamesStatsOverlay;
