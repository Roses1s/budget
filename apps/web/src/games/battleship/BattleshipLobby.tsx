import {
  type BattleshipListResponse,
  type BattleshipMatchSummaryDto,
  type BattleshipMode,
  type BattleshipRuleSet,
} from '@budget/shared';
import { Bot, Brain, Flame, Gift, Ship, Swords, Users, Zap } from 'lucide-react';
import type { Dispatch, SetStateAction } from 'react';
import { CleanupBotMatchesButton } from '../shared/CleanupBotMatchesButton';
import { formatShotsCount } from '../shared/format';
import { GameWagerPicker } from '../shared/GameWagerPicker';
import { triggerHaptic } from '../../lib/haptics';
import { MODE_LABELS, RULES_LABELS } from './constants';

interface BattleshipLobbyProps {
  data: BattleshipListResponse | undefined;
  activePvpMatch: BattleshipMatchSummaryDto | null;
  isLoading: boolean;
  isError: boolean;
  isFetching: boolean;
  onRefetch: () => void;
  selectedRules: BattleshipRuleSet;
  onSelectRules: Dispatch<SetStateAction<BattleshipRuleSet>>;
  actionError: string | null;
  onOpenMatch: (id: string) => void;
  onCreateMatch: (mode: BattleshipMode) => void;
  creating: boolean;
  partnerOnline: boolean;
  wagerInput: string;
  setWagerInput: Dispatch<SetStateAction<string>>;
  onCleaned: () => void;
}

export function BattleshipLobby({
  data,
  activePvpMatch,
  isLoading,
  isError,
  isFetching,
  onRefetch,
  selectedRules,
  onSelectRules,
  actionError,
  onOpenMatch,
  onCreateMatch,
  creating,
  partnerOnline,
  wagerInput,
  setWagerInput,
  onCleaned,
}: BattleshipLobbyProps) {
  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-accent-soft text-accent">
            <Ship className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-semibold text-text">Морской бой</h1>
            <p className="text-xs text-text-muted">
              Классика 10×10 или Залповый огонь · с партнёром или против бота
            </p>
          </div>
        </div>

        {/* Rule set switcher */}
        <div
          className="grid grid-cols-2 gap-1 rounded-xl border border-border bg-surface p-1"
          role="radiogroup"
          aria-label="Режим правил"
        >
          {(['classic', 'salvo'] as const).map((rule) => {
            const active = selectedRules === rule;
            return (
              <button
                key={rule}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => {
                  triggerHaptic(8);
                  onSelectRules(rule);
                }}
                className={`no-select inline-flex h-9 items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors ${
                  active ? 'bg-accent text-accent-fg' : 'text-text-secondary hover:text-text'
                }`}
              >
                {rule === 'salvo' ? <Zap className="h-3.5 w-3.5" /> : null}
                <span>{RULES_LABELS[rule]}</span>
              </button>
            );
          })}
        </div>
      </div>

      {selectedRules === 'salvo' ? (
        <div className="rounded-xl border border-warning/30 bg-warning-soft px-3.5 py-2.5 text-xs text-text-secondary">
          <span className="font-semibold text-warning">Залповый огонь:</span> за один ход вы делаете
          столько выстрелов, сколько у вас осталось живых кораблей.
        </div>
      ) : null}

      {actionError ? (
        <div className="rounded-xl bg-expense-soft px-3.5 py-2.5 text-xs font-medium text-expense">
          {actionError}
        </div>
      ) : null}

      {isLoading && !data ? (
        <div className="h-32 animate-pulse rounded-2xl border border-border bg-surface" />
      ) : isError && !data ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-expense/35 bg-surface px-4 py-3 text-xs text-expense">
          <span>Не удалось загрузить список матчей «Морского боя».</span>
          <button
            type="button"
            disabled={isFetching}
            onClick={() => void onRefetch()}
            className="no-select rounded-lg border border-expense/35 bg-bg px-2.5 py-1 font-semibold hover:bg-surface-subtle disabled:opacity-50"
          >
            Повторить
          </button>
        </div>
      ) : null}

      {/* Active matches */}
      {data && data.activeMatches.length > 0 ? (
        <section className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-text-muted">
              Активные матчи
            </h2>
            <CleanupBotMatchesButton
              gameSlug="battleship"
              count={data.activeMatches.filter((m) => m.mode !== 'pvp').length}
              onCleaned={onCleaned}
            />
          </div>
          <div className="space-y-2">
            {data.activeMatches.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onOpenMatch(m.id)}
                className="no-select flex w-full items-center justify-between gap-3 rounded-2xl border border-accent/40 bg-accent-soft/50 p-4 text-left transition-colors hover:bg-accent-soft"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate text-sm font-semibold text-text">
                      {m.opponentName}
                    </span>
                    <span className="rounded-md bg-surface px-1.5 py-0.5 text-[11px] font-medium text-text-secondary">
                      {MODE_LABELS[m.mode]}
                    </span>
                    {m.rules === 'salvo' ? (
                      <span className="rounded-md bg-warning-soft px-1.5 py-0.5 text-[11px] font-medium text-warning">
                        Залп
                      </span>
                    ) : null}
                    {m.wager ? (
                      <span className="inline-flex items-center gap-1 rounded-md bg-surface px-1.5 py-0.5 text-[11px] font-medium text-accent">
                        <Gift className="h-3 w-3" />
                        <span className="max-w-[140px] truncate">{m.wager}</span>
                      </span>
                    ) : null}
                  </div>
                  <div className="mt-0.5 text-xs text-text-secondary">
                    {m.status === 'setup'
                      ? m.needsMySetup
                        ? 'Расставьте корабли'
                        : 'Ожидаем расстановку соперника'
                      : m.isMyTurn
                        ? m.rules === 'salvo'
                          ? `Ваш ход! Осталось выстрелов: ${m.shotsLeftInTurn}`
                          : 'Ваш ход!'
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
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {activePvpMatch ? (
          <div className="flex flex-col justify-between rounded-2xl border border-accent/45 bg-accent-soft/45 p-4 text-left sm:col-span-2 lg:col-span-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface text-accent">
                  <Users className="h-5 w-5" />
                </span>
                <div>
                  <div className="text-sm font-semibold text-text">
                    Уже идёт партия вдвоём ({activePvpMatch.opponentName})
                  </div>
                  <p className="mt-0.5 text-xs text-text-secondary">
                    Новую партию с партнёром можно начать после завершения текущей — а с ботом можно
                    играть прямо сейчас.
                  </p>
                  {activePvpMatch.wager ? (
                    <div className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-accent">
                      <Gift className="h-3.5 w-3.5" />
                      <span>На кону: {activePvpMatch.wager}</span>
                    </div>
                  ) : null}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onOpenMatch(activePvpMatch.id)}
                className="no-select inline-flex min-h-[38px] shrink-0 items-center justify-center rounded-xl bg-accent px-4 text-xs font-semibold text-accent-fg active:scale-[0.98]"
              >
                Продолжить партию
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col justify-between rounded-2xl border border-border bg-surface p-4 text-left sm:col-span-2 lg:col-span-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
                  <Users className="h-5 w-5" />
                </span>
                <div>
                  <div className="text-sm font-semibold text-text">Онлайн 1 на 1</div>
                  <p className="text-xs text-text-muted">
                    Играйте вдвоём в реальном времени — просто так или на желание
                  </p>
                </div>
              </div>
              {partnerOnline ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-income-soft px-2.5 py-1 text-[11px] font-medium text-income">
                  <span className="h-1.5 w-1.5 rounded-full bg-income" />
                  Партнёр в сети
                </span>
              ) : null}
            </div>

            {/* Optional wager ("Партия на желание") */}
            <div className="mt-3">
              <GameWagerPicker
                value={wagerInput}
                onChange={setWagerInput}
                label="На желание (необязательно)"
              />
            </div>

            <button
              type="button"
              disabled={creating}
              onClick={() => onCreateMatch('pvp')}
              className="no-select mt-3.5 flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-accent px-4 text-xs font-semibold text-accent-fg active:scale-[0.98] disabled:opacity-50"
            >
              <Swords className="h-4 w-4" />
              <span>{wagerInput.trim() ? 'Начать партию на желание' : 'Начать партию вдвоём'}</span>
            </button>
          </div>
        )}

        <button
          type="button"
          disabled={creating}
          onClick={() => onCreateMatch('bot_hard')}
          className="no-select flex flex-col items-start rounded-2xl border border-border bg-surface p-4 text-left transition-colors hover:border-accent hover:bg-surface-subtle/40 disabled:opacity-50"
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-expense-soft text-expense">
            <Brain className="h-5 w-5" />
          </span>
          <div className="mt-3 text-sm font-semibold text-text">Бот · сложный</div>
          <p className="mt-1 text-xs text-text-muted">
            Строит вероятностную тепловую карту по оставшимся кораблям и точно добивает.
          </p>
        </button>

        <button
          type="button"
          disabled={creating}
          onClick={() => onCreateMatch('bot_medium')}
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
          disabled={creating}
          onClick={() => onCreateMatch('bot_easy')}
          className="no-select flex flex-col items-start rounded-2xl border border-border bg-surface p-4 text-left transition-colors hover:border-accent hover:bg-surface-subtle/40 disabled:opacity-50 sm:col-span-2 lg:col-span-1"
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-surface-subtle text-text-secondary">
            <Bot className="h-5 w-5" />
          </span>
          <div className="mt-3 text-sm font-semibold text-text">Бот · лёгкий</div>
          <p className="mt-1 text-xs text-text-muted">
            Спокойная партия со случайными выстрелами бота.
          </p>
        </button>
      </section>

      {/* Rich Pair & Personal Stats */}
      {data ? (
        <section className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-2xl border border-border bg-surface p-4">
            <div className="flex items-center justify-between">
              <div className="text-xs font-medium text-text-muted">
                Счёт пары ({data.stats.myName} : {data.stats.partnerName ?? 'Партнёр'})
              </div>
              {data.stats.pvpCurrentStreak && data.stats.pvpCurrentStreak.count >= 2 ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-warning-soft px-2 py-0.5 text-[11px] font-semibold text-warning tabular-nums">
                  <Flame className="h-3 w-3" />
                  {data.stats.pvpCurrentStreak.by === 'me'
                    ? data.stats.myName
                    : (data.stats.partnerName ?? 'Партнёр')}{' '}
                  · серия {data.stats.pvpCurrentStreak.count}
                </span>
              ) : null}
            </div>
            <div className="mt-1.5 text-2xl font-semibold text-text tabular-nums">
              {data.stats.pvpMyWins} : {data.stats.pvpPartnerWins}
            </div>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-text-muted tabular-nums">
              <span>
                Против ботов: {data.stats.botWins} побед · {data.stats.botLosses} пораж.
              </span>
            </div>
          </div>

          <div className="rounded-2xl border border-border bg-surface p-4">
            <div className="text-xs font-medium text-text-muted">Ваши рекорды</div>
            <div className="mt-2 grid grid-cols-2 gap-3 tabular-nums">
              <div>
                <div className="text-[11px] text-text-muted">Лучшая точность</div>
                <div className="mt-0.5 text-lg font-semibold text-text">
                  {data.stats.bestAccuracyPercent !== null
                    ? `${data.stats.bestAccuracyPercent}%`
                    : '—'}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-text-muted">Быстрая победа</div>
                <div className="mt-0.5 text-lg font-semibold text-text">
                  {data.stats.fastestWinMoves !== null
                    ? formatShotsCount(data.stats.fastestWinMoves)
                    : '—'}
                </div>
              </div>
            </div>
          </div>
        </section>
      ) : null}

      {/* Recent finished matches */}
      {data && data.recentMatches.length > 0 ? (
        <section className="rounded-2xl border border-border bg-surface p-4">
          <h2 className="mb-3 text-sm font-semibold text-text">Недавние партии</h2>
          <div className="divide-y divide-border">
            {data.recentMatches.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onOpenMatch(m.id)}
                className="no-select flex min-h-[48px] w-full items-center justify-between gap-3 py-2.5 text-left transition-colors hover:bg-surface-subtle/40"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5 text-sm font-medium text-text">
                    <span className="truncate">{m.opponentName}</span>
                    {m.rules === 'salvo' ? (
                      <span className="rounded bg-surface-subtle px-1.5 py-0.5 text-[10px] text-text-muted">
                        Залп
                      </span>
                    ) : null}
                  </div>
                  <div className="text-xs text-text-muted tabular-nums">
                    {MODE_LABELS[m.mode]} · {formatShotsCount(m.moveCount)}
                  </div>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${
                    m.didIWin ? 'bg-income-soft text-income' : 'bg-expense-soft text-expense'
                  }`}
                >
                  {m.didIWin ? 'Победа' : 'Поражение'}
                </span>
              </button>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
