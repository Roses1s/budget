import {
  pluralizeRu,
  type UnoListResponse,
  type UnoMatchSummaryDto,
  type UnoMode,
  type UnoRuleSet,
} from '@budget/shared';
import {
  AlertTriangle,
  Bot,
  ChevronDown,
  ChevronUp,
  Gift,
  HelpCircle,
  Loader2,
  Play,
  RefreshCw,
  Sparkles,
  Users,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { triggerHaptic } from '../../lib/haptics';
import { GameWagerPicker } from '../shared/GameWagerPicker';
import { CleanupBotMatchesButton } from '../shared/CleanupBotMatchesButton';
import { useCreateUnoDeluxeMatchMutation } from './hooks';
import { UnoDeluxeRulesModal } from './UnoDeluxeRulesModal';
import { THEME_ORDER } from './utils';

interface UnoDeluxeLobbyProps {
  listData: UnoListResponse | undefined;
  isLoading?: boolean;
  isError?: boolean;
  onRetry?: () => void;
  initialWager?: string;
  showRules: boolean;
  onOpenRules: () => void;
  onCloseRules: () => void;
  onOpenMatch: (id: string) => void;
}

export function UnoDeluxeLobby({
  listData,
  isLoading = false,
  isError = false,
  onRetry,
  initialWager = '',
  showRules,
  onOpenRules,
  onCloseRules,
  onOpenMatch,
}: UnoDeluxeLobbyProps) {
  const [selectedMode, setSelectedMode] = useState<UnoMode>('pvp');
  const [selectedRules, setSelectedRules] = useState<UnoRuleSet>('stack');
  const [wager, setWager] = useState(initialWager);
  const [lobbyError, setLobbyError] = useState<string | null>(null);
  const [historyFilter, setHistoryFilter] = useState<'all' | 'pvp' | 'bot'>('all');
  const [showAllFinished, setShowAllFinished] = useState(false);

  useEffect(() => {
    if (initialWager) {
      setSelectedMode('pvp');
      setWager(initialWager);
    }
  }, [initialWager]);

  const createMut = useCreateUnoDeluxeMatchMutation();

  const handleCreateMatch = async () => {
    setLobbyError(null);
    triggerHaptic(12);
    try {
      const res = await createMut.mutateAsync({
        mode: selectedMode,
        rules: selectedRules,
        wager: selectedMode === 'pvp' && wager.trim() ? wager.trim() : undefined,
      });
      setWager('');
      onOpenMatch(res.match.id);
    } catch (err) {
      setLobbyError(err instanceof Error ? err.message : 'Не удалось создать партию');
    }
  };

  const activeMatches: UnoMatchSummaryDto[] = listData?.activeMatches ?? [];
  const finishedMatches: UnoMatchSummaryDto[] = listData?.recentMatches ?? [];
  const stats = listData?.stats;
  const themeCount = THEME_ORDER.length;

  const filteredFinished = finishedMatches.filter((m) => {
    if (historyFilter === 'pvp') return m.mode === 'pvp';
    if (historyFilter === 'bot') return m.mode !== 'pvp';
    return true;
  });
  const visibleFinished = showAllFinished ? filteredFinished : filteredFinished.slice(0, 5);
  const hiddenCount = Math.max(0, filteredFinished.length - visibleFinished.length);
  const hasMixedModes =
    finishedMatches.some((m) => m.mode === 'pvp') && finishedMatches.some((m) => m.mode !== 'pvp');

  return (
    <div className="space-y-4">
      {/* Header banner */}
      <section className="relative overflow-hidden rounded-3xl border border-border bg-gradient-to-br from-emerald-900 via-emerald-950 to-zinc-950 p-5 text-white shadow-sm">
        <div className="relative z-10 flex items-start justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-200">
              <Sparkles className="h-3 w-3" />
              <span>Графический стол</span>
            </div>
            <h1 className="mt-2 text-lg font-bold tracking-tight">УНО</h1>
            <p className="mt-1 text-xs leading-relaxed text-white/80">
              Веер карт со свайпом вверх, 3D-переворот, {themeCount}{' '}
              {pluralizeRu(themeCount, 'тема', 'темы', 'тем')} оформления и живые спецэффекты.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenRules}
            aria-label="Правила УНО"
            className="no-select flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/12 text-white/90 hover:bg-white/20"
          >
            <HelpCircle className="h-4 w-4" />
          </button>
        </div>

        {stats ? (
          <div className="relative z-10 mt-4 grid grid-cols-2 gap-2">
            <div className="rounded-2xl bg-black/30 px-3 py-2 backdrop-blur-sm">
              <div className="text-[10px] uppercase tracking-wide text-white/65">Вдвоём</div>
              <div className="mt-0.5 text-sm font-bold tabular-nums">
                {stats.pvpWins} : {stats.pvpLosses}
              </div>
              {stats.currentWinStreak > 0 ? (
                <div className="mt-0.5 text-[10px] font-medium text-amber-200/90">
                  Серия побед: {stats.currentWinStreak}
                </div>
              ) : null}
            </div>
            <div className="rounded-2xl bg-black/30 px-3 py-2 backdrop-blur-sm">
              <div className="text-[10px] uppercase tracking-wide text-white/65">Против бота</div>
              <div className="mt-0.5 text-sm font-bold tabular-nums">
                {stats.botWins} : {stats.botLosses}
              </div>
            </div>
          </div>
        ) : null}
      </section>

      {/* Loading / error state for matches & stats */}
      {isError && !listData ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-expense/35 bg-expense-soft/60 px-3.5 py-2.5 text-xs text-expense"
        >
          <span className="inline-flex items-center gap-1.5 font-medium">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>Не удалось загрузить партии и статистику УНО</span>
          </span>
          {onRetry ? (
            <button
              type="button"
              onClick={onRetry}
              className="no-select inline-flex items-center gap-1 rounded-lg bg-surface px-2.5 py-1 text-[11px] font-semibold text-text ring-1 ring-border hover:bg-surface-subtle"
            >
              <RefreshCw className="h-3 w-3" />
              <span>Повторить</span>
            </button>
          ) : null}
        </div>
      ) : isLoading && !listData ? (
        <div className="flex items-center gap-2 rounded-2xl border border-border bg-surface px-3.5 py-3 text-xs text-text-muted">
          <Loader2 className="h-4 w-4 animate-spin text-accent" />
          <span>Загружаем партии и статистику…</span>
        </div>
      ) : null}

      {/* Active matches */}
      {activeMatches.length > 0 ? (
        <section className="space-y-2 rounded-2xl border border-accent/35 bg-accent-soft/30 p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <div className="text-xs font-semibold text-text">
                Активные партии ({activeMatches.length})
              </div>
              {listData && listData.pendingTurnsCount > 0 ? (
                <span
                  role="status"
                  className="rounded-full bg-accent-soft px-2 py-0.5 text-[10px] font-semibold text-accent"
                >
                  Ждут вашего действия: {listData.pendingTurnsCount}
                </span>
              ) : null}
            </div>
            <CleanupBotMatchesButton
              gameSlug="uno-deluxe"
              count={activeMatches.filter((m) => m.mode !== 'pvp').length}
            />
          </div>
          <div className="space-y-2">
            {activeMatches.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  triggerHaptic(10);
                  onOpenMatch(m.id);
                }}
                className="no-select flex w-full items-center justify-between gap-3 rounded-xl border border-border bg-surface px-3.5 py-2.5 text-left transition-colors hover:border-accent"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-text">
                    <span className="truncate">{m.opponentName}</span>
                    <span className="rounded-full bg-surface-subtle px-2 py-0.5 text-[10px] font-medium text-text-muted">
                      {m.rules === 'stack' ? 'Цепочка' : 'Классика'}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-text-muted">
                    {m.canCatchOpponentUno ? (
                      <span className="font-semibold text-expense">Можно поймать «УНО!»</span>
                    ) : m.isMyTurn ? (
                      <span className="font-semibold text-accent">Ваш ход</span>
                    ) : (
                      'Ожидание соперника'
                    )}
                    {' · '}Ход {m.moveCount} · Карт: {m.myCardCount} / {m.opponentCardCount}
                  </div>
                  {m.wager ? (
                    <div className="mt-1 inline-flex min-w-0 max-w-full items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-600 dark:text-amber-300">
                      <Gift className="h-3 w-3 shrink-0" />
                      <span className="min-w-0 truncate">{m.wager}</span>
                    </div>
                  ) : null}
                </div>
                <span className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-accent px-3 py-1.5 text-xs font-semibold text-accent-fg">
                  <Play className="h-3 w-3" />
                  <span>Стол</span>
                </span>
              </button>
            ))}
          </div>
        </section>
      ) : null}

      {/* New match card */}
      <section className="space-y-3.5 rounded-2xl border border-border bg-surface p-4">
        <div className="text-xs font-semibold text-text">Новая партия</div>

        {/* Mode */}
        <div role="group" aria-label="Режим игры" className="grid grid-cols-3 gap-2">
          {(
            [
              { id: 'pvp', label: 'Вдвоём', icon: Users },
              { id: 'bot_easy', label: 'Бот · лёгк.', icon: Bot },
              { id: 'bot_hard', label: 'Бот · сложн.', icon: Bot },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = selectedMode === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  triggerHaptic(6);
                  setSelectedMode(item.id);
                }}
                className={`no-select flex flex-col items-center gap-1 rounded-xl border px-2 py-2.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'border-accent bg-accent-soft text-accent'
                    : 'border-border bg-bg text-text-secondary hover:text-text'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Rules */}
        <div role="group" aria-label="Правила игры" className="grid grid-cols-2 gap-2">
          {(
            [
              { id: 'stack', title: 'Цепочка +2/+4', desc: 'Штрафы можно переводить' },
              { id: 'classic', title: 'Классика', desc: 'Без перевода штрафов' },
            ] as const
          ).map((r) => {
            const active = selectedRules === r.id;
            return (
              <button
                key={r.id}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  triggerHaptic(6);
                  setSelectedRules(r.id);
                }}
                className={`no-select rounded-xl border p-2.5 text-left transition-colors ${
                  active
                    ? 'border-accent bg-accent-soft'
                    : 'border-border bg-bg hover:border-text-muted/40'
                }`}
              >
                <div className={`text-xs font-semibold ${active ? 'text-accent' : 'text-text'}`}>
                  {r.title}
                </div>
                <div className="mt-0.5 text-[11px] text-text-muted">{r.desc}</div>
              </button>
            );
          })}
        </div>

        {/* Wager picker for PvP */}
        {selectedMode === 'pvp' ? <GameWagerPicker value={wager} onChange={setWager} /> : null}

        {lobbyError ? (
          <div
            role="alert"
            className="rounded-xl bg-expense-soft px-3 py-2 text-xs font-medium text-expense"
          >
            {lobbyError}
          </div>
        ) : null}

        <button
          type="button"
          disabled={createMut.isPending}
          onClick={() => void handleCreateMatch()}
          className="no-select flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-accent px-4 text-sm font-semibold text-accent-fg shadow-sm transition-opacity active:opacity-90 disabled:opacity-50"
        >
          {createMut.isPending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Sparkles className="h-4 w-4" />
          )}
          <span>Открыть игровой стол</span>
        </button>
      </section>

      {/* Finished history */}
      {finishedMatches.length > 0 ? (
        <section className="space-y-2.5 rounded-2xl border border-border bg-surface p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-semibold text-text">
              Последние завершённые ({filteredFinished.length})
            </div>
            {hasMixedModes ? (
              <div
                role="group"
                aria-label="Фильтр завершённых партий"
                className="flex items-center gap-1 rounded-xl bg-bg p-0.5 text-[11px]"
              >
                {(
                  [
                    { id: 'all', label: 'Все' },
                    { id: 'pvp', label: 'Вдвоём' },
                    { id: 'bot', label: 'Бот' },
                  ] as const
                ).map((tab) => {
                  const active = historyFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        triggerHaptic(6);
                        setHistoryFilter(tab.id);
                        setShowAllFinished(false);
                      }}
                      className={`no-select rounded-lg px-2 py-0.5 font-medium transition-colors ${
                        active
                          ? 'bg-accent text-accent-fg shadow-xs'
                          : 'text-text-muted hover:text-text'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>

          {visibleFinished.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border py-4 text-center text-xs text-text-muted">
              В этом фильтре завершённых партий пока нет
            </div>
          ) : (
            <div className="space-y-1.5">
              {visibleFinished.map((m) => {
                const canClaimPrize =
                  m.mode === 'pvp' && m.didIWin === true && Boolean(m.wager) && !m.wagerClaimed;
                const prizeClaimed =
                  m.mode === 'pvp' && m.didIWin === true && Boolean(m.wager) && m.wagerClaimed;

                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onOpenMatch(m.id)}
                    className={`no-select flex w-full items-center justify-between gap-2 rounded-xl border bg-bg px-3 py-2 text-left text-xs transition-colors hover:border-accent ${
                      canClaimPrize ? 'border-amber-400/60' : 'border-border'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate font-semibold text-text">{m.opponentName}</span>
                        <span className="rounded-full bg-surface-subtle px-1.5 py-0.5 text-[10px] font-medium text-text-muted">
                          {m.rules === 'stack' ? 'Цепочка' : 'Классика'}
                        </span>
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-text-muted">
                        <span>Ходов: {m.moveCount}</span>
                        {m.wager ? (
                          <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-300">
                            <Gift className="h-3 w-3 shrink-0" />
                            <span className="truncate">{m.wager}</span>
                          </span>
                        ) : null}
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-col items-end gap-1">
                      {canClaimPrize ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500 px-2.5 py-0.5 text-[10px] font-bold text-zinc-950 shadow-xs">
                          <Gift className="h-3 w-3" />
                          <span>Забрать приз</span>
                        </span>
                      ) : (
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            m.didIWin
                              ? 'bg-income-soft text-income'
                              : 'bg-expense-soft text-expense'
                          }`}
                        >
                          {m.didIWin ? 'Победа' : 'Поражение'}
                        </span>
                      )}
                      {prizeClaimed ? (
                        <span className="text-[10px] font-medium text-text-muted">
                          Приз получен
                        </span>
                      ) : null}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {filteredFinished.length > 5 ? (
            <button
              type="button"
              onClick={() => {
                triggerHaptic(6);
                setShowAllFinished((v) => !v);
              }}
              className="no-select flex w-full items-center justify-center gap-1.5 rounded-xl border border-border bg-bg py-2 text-xs font-semibold text-text-secondary transition-colors hover:border-accent hover:text-text"
            >
              {showAllFinished ? (
                <>
                  <ChevronUp className="h-3.5 w-3.5" />
                  <span>Свернуть</span>
                </>
              ) : (
                <>
                  <ChevronDown className="h-3.5 w-3.5" />
                  <span>Показать ещё ({hiddenCount})</span>
                </>
              )}
            </button>
          ) : null}
        </section>
      ) : null}

      <UnoDeluxeRulesModal open={showRules} onClose={onCloseRules} />
    </div>
  );
}
