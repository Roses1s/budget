import {
  computeImportantDateMetrics,
  IMPORTANT_DATE_ICONS,
  pluralizeRuDays,
  pluralizeRuYears,
  type ImportantDateDto,
  type ImportantDateIcon,
  type ImportantDateKind,
} from '@budget/shared';
import * as Switch from '@radix-ui/react-switch';
import { Calendar, Heart, Plus, Repeat, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  useCreateImportantDateMutation,
  useDeleteImportantDateMutation,
  useUpdateImportantDateMutation,
} from '../../hooks/useTogether';
import { formatRuShortDate, todayIso } from '../../lib/date';
import { triggerHaptic } from '../../lib/haptics';
import { DATE_ICON_LABELS, DATE_ICON_MAP } from '../../lib/togetherUi';
import { AdaptiveOverlay } from '../AdaptiveOverlay';

function formatFullRuDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  return new Date(y, m - 1, d).toLocaleDateString('ru-RU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

interface ImportantDatesSectionProps {
  dates: ImportantDateDto[];
}

export function ImportantDatesSection({ dates }: ImportantDatesSectionProps) {
  const createDate = useCreateImportantDateMutation();
  const updateDate = useUpdateImportantDateMutation();
  const deleteDate = useDeleteImportantDateMutation();

  const [dateOverlayOpen, setDateOverlayOpen] = useState(false);
  const [editingDate, setEditingDate] = useState<ImportantDateDto | null>(null);
  const [dateTitle, setDateTitle] = useState('');
  const [dateValue, setDateValue] = useState(todayIso);
  const [dateKind, setDateKind] = useState<ImportantDateKind>('countdown');
  const [dateRepeat, setDateRepeat] = useState(false);
  const [dateIcon, setDateIcon] = useState<ImportantDateIcon>('Heart');
  const [dateError, setDateError] = useState<string | null>(null);

  const today = todayIso();

  const sinceDates = useMemo(
    () =>
      dates
        .filter((d) => d.kind === 'since')
        .map((d) => ({
          date: d,
          metrics: computeImportantDateMetrics(d.date, d.kind, d.repeatYearly, today),
        })),
    [dates, today],
  );

  const countdownDates = useMemo(
    () =>
      dates
        .filter((d) => d.kind === 'countdown')
        .map((d) => ({
          date: d,
          metrics: computeImportantDateMetrics(d.date, d.kind, d.repeatYearly, today),
        }))
        .sort((a, b) => {
          // Upcoming first (0, 1, 2...), then past (-1, -2...)
          const aPast = a.metrics.daysDelta < 0;
          const bPast = b.metrics.daysDelta < 0;
          if (aPast !== bPast) return aPast ? 1 : -1;
          return aPast
            ? b.metrics.daysDelta - a.metrics.daysDelta
            : a.metrics.daysDelta - b.metrics.daysDelta;
        }),
    [dates, today],
  );

  const openCreateDate = (defaultKind: ImportantDateKind = 'countdown') => {
    triggerHaptic(8);
    setEditingDate(null);
    setDateTitle('');
    setDateValue(todayIso());
    setDateKind(defaultKind);
    setDateRepeat(defaultKind === 'since');
    setDateIcon(defaultKind === 'since' ? 'Heart' : 'Calendar');
    setDateError(null);
    setDateOverlayOpen(true);
  };

  const openEditDate = (item: ImportantDateDto) => {
    triggerHaptic(6);
    setEditingDate(item);
    setDateTitle(item.title);
    setDateValue(item.date);
    setDateKind(item.kind);
    setDateRepeat(item.repeatYearly);
    setDateIcon(item.icon);
    setDateError(null);
    setDateOverlayOpen(true);
  };

  const handleSaveDate = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = dateTitle.trim();
    if (!trimmed) {
      setDateError('Введите название даты');
      return;
    }
    setDateError(null);
    try {
      const payload = {
        title: trimmed,
        date: dateValue,
        kind: dateKind,
        repeatYearly: dateKind === 'since' ? true : dateRepeat,
        icon: dateIcon,
      };
      if (editingDate) {
        await updateDate.mutateAsync({ id: editingDate.id, input: payload });
      } else {
        await createDate.mutateAsync(payload);
      }
      triggerHaptic(12);
      setDateOverlayOpen(false);
    } catch (err) {
      setDateError(err instanceof Error ? err.message : 'Не удалось сохранить дату');
    }
  };

  const handleDeleteDate = async () => {
    if (!editingDate) return;
    try {
      await deleteDate.mutateAsync(editingDate.id);
      triggerHaptic(10);
      setDateOverlayOpen(false);
    } catch (err) {
      setDateError(err instanceof Error ? err.message : 'Не удалось удалить дату');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-text">Важные даты</h2>
          <p className="text-xs text-text-muted">
            Сколько дней вы вместе и обратный отсчёт до событий
          </p>
        </div>
        <button
          type="button"
          onClick={() => openCreateDate('countdown')}
          className="no-select inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl bg-accent px-3.5 text-xs font-medium text-accent-fg active:opacity-90"
        >
          <Plus className="h-4 w-4" />
          <span>Дата</span>
        </button>
      </div>

      {dates.length === 0 ? (
        <section className="rounded-card border border-dashed border-border bg-surface p-5 text-center">
          <p className="text-sm font-medium text-text">Важных дат пока нет</p>
          <p className="mt-1 text-xs text-text-muted">
            Добавьте дату начала отношений («Мы вместе»), дни рождения или ближайший отпуск.
          </p>
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            <button
              type="button"
              onClick={() => openCreateDate('since')}
              className="no-select inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-accent px-3.5 text-xs font-medium text-accent-fg active:opacity-90"
            >
              <Heart className="h-4 w-4" />
              <span>Добавить «Мы вместе»</span>
            </button>
            <button
              type="button"
              onClick={() => openCreateDate('countdown')}
              className="no-select inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-border bg-bg px-3.5 text-xs font-medium text-text active:opacity-80"
            >
              <Calendar className="h-4 w-4" />
              <span>Обратный отсчёт</span>
            </button>
          </div>
        </section>
      ) : (
        <>
          {/* 'since' milestone cards */}
          {sinceDates.map(({ date: item, metrics }) => {
            const Icon = DATE_ICON_MAP[item.icon];
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => openEditDate(item)}
                className="no-select w-full rounded-card border border-accent/35 bg-surface p-4 text-left transition-colors hover:border-accent active:opacity-85"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-accent-soft text-accent">
                      <Icon className="h-5 w-5" />
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-text">{item.title}</div>
                      <div className="text-xs text-text-muted">с {formatFullRuDate(item.date)}</div>
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="tabular-nums text-2xl font-bold tracking-tight text-accent">
                      {metrics.daysDelta.toLocaleString('ru-RU')}
                    </div>
                    <div className="text-[11px] font-medium text-text-muted">
                      {pluralizeRuDays(metrics.daysDelta)}
                    </div>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5 text-xs text-text-secondary">
                  <span>
                    {metrics.completedYears > 0
                      ? `Полных лет: ${metrics.completedYears} ${pluralizeRuYears(metrics.completedYears)}`
                      : 'Первый год вместе'}
                  </span>
                  {metrics.nextAnniversaryInDays !== null ? (
                    <span className={metrics.isToday ? 'font-semibold text-accent' : ''}>
                      {metrics.isToday
                        ? 'Сегодня годовщина!'
                        : `До годовщины: ${metrics.nextAnniversaryInDays} ${pluralizeRuDays(metrics.nextAnniversaryInDays)}`}
                    </span>
                  ) : null}
                </div>
              </button>
            );
          })}

          {/* 'countdown' event cards */}
          {countdownDates.length > 0 ? (
            <section className="divide-y divide-border rounded-card border border-border bg-surface px-4">
              {countdownDates.map(({ date: item, metrics }) => {
                const Icon = DATE_ICON_MAP[item.icon];
                const days = metrics.daysDelta;
                const badgeLabel =
                  days === 0
                    ? 'Сегодня!'
                    : days === 1
                      ? 'Завтра'
                      : days > 1
                        ? `через ${days} ${pluralizeRuDays(days)}`
                        : `${Math.abs(days)} ${pluralizeRuDays(days)} назад`;

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => openEditDate(item)}
                    className="no-select flex min-h-[60px] w-full items-center justify-between gap-3 py-3 text-left active:opacity-75"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                          metrics.isToday
                            ? 'bg-accent text-accent-fg'
                            : 'bg-surface-subtle text-text-secondary'
                        }`}
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium text-text">{item.title}</div>
                        <div className="flex items-center gap-1.5 text-xs text-text-muted">
                          <span>{formatRuShortDate(metrics.nextDateIso)}</span>
                          {item.repeatYearly ? (
                            <span className="inline-flex items-center gap-0.5">
                              · <Repeat className="h-3 w-3" /> каждый год
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </div>

                    <span
                      className={`tabular-nums shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${
                        metrics.isToday
                          ? 'bg-accent text-accent-fg'
                          : days > 0
                            ? 'bg-accent-soft text-accent'
                            : 'bg-surface-subtle text-text-muted'
                      }`}
                    >
                      {badgeLabel}
                    </span>
                  </button>
                );
              })}
            </section>
          ) : null}
        </>
      )}

      {/* Important date create/edit overlay */}
      <AdaptiveOverlay
        open={dateOverlayOpen}
        onOpenChange={setDateOverlayOpen}
        title={editingDate ? 'Редактировать дату' : 'Новая важная дата'}
      >
        <form onSubmit={handleSaveDate} className="space-y-4">
          {/* Kind switcher */}
          <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-border bg-bg p-1">
            <button
              type="button"
              onClick={() => {
                setDateKind('since');
                setDateRepeat(true);
              }}
              className={`no-select min-h-[38px] rounded-lg px-2 text-xs font-medium transition-colors ${
                dateKind === 'since'
                  ? 'bg-accent text-accent-fg'
                  : 'text-text-secondary hover:text-text'
              }`}
            >
              Сколько дней вместе
            </button>
            <button
              type="button"
              onClick={() => setDateKind('countdown')}
              className={`no-select min-h-[38px] rounded-lg px-2 text-xs font-medium transition-colors ${
                dateKind === 'countdown'
                  ? 'bg-accent text-accent-fg'
                  : 'text-text-secondary hover:text-text'
              }`}
            >
              Обратный отсчёт
            </button>
          </div>

          <div>
            <label htmlFor="date-title" className="mb-1 block text-xs font-medium text-text-muted">
              Название
            </label>
            <input
              id="date-title"
              type="text"
              maxLength={80}
              value={dateTitle}
              onChange={(e) => setDateTitle(e.target.value)}
              placeholder={dateKind === 'since' ? 'Например: Мы вместе' : 'Например: Отпуск в Сочи'}
              className="w-full rounded-xl border border-border bg-bg px-3.5 py-2.5 text-base text-text outline-none placeholder:text-text-muted focus:border-accent"
            />
          </div>

          <div>
            <label htmlFor="date-iso" className="mb-1 block text-xs font-medium text-text-muted">
              Дата
            </label>
            <input
              id="date-iso"
              type="date"
              value={dateValue}
              onChange={(e) => setDateValue(e.target.value)}
              className="w-full rounded-xl border border-border bg-bg px-3.5 py-2.5 text-base text-text outline-none focus:border-accent"
            />
          </div>

          {dateKind === 'countdown' ? (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-bg px-3.5 py-2.5">
              <div>
                <div className="text-sm font-medium text-text">Повторять каждый год</div>
                <div className="text-xs text-text-muted">Для дней рождения и годовщин</div>
              </div>
              <Switch.Root
                checked={dateRepeat}
                onCheckedChange={setDateRepeat}
                aria-label="Повторять каждый год"
                className="no-select relative h-7 w-12 shrink-0 rounded-full border border-border bg-surface-subtle transition-colors data-[state=checked]:border-accent data-[state=checked]:bg-accent"
              >
                <Switch.Thumb className="block h-5 w-5 translate-x-1 rounded-full bg-white shadow transition-transform data-[state=checked]:translate-x-6" />
              </Switch.Root>
            </div>
          ) : null}

          <div>
            <div className="mb-1.5 text-xs font-medium text-text-muted">Иконка</div>
            <div className="grid grid-cols-4 gap-2">
              {IMPORTANT_DATE_ICONS.map((iconName) => {
                const Icon = DATE_ICON_MAP[iconName];
                const selected = dateIcon === iconName;
                return (
                  <button
                    key={iconName}
                    type="button"
                    onClick={() => setDateIcon(iconName)}
                    className={`no-select flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-xl border text-[11px] font-medium transition-colors ${
                      selected
                        ? 'border-accent bg-accent-soft text-accent'
                        : 'border-border bg-bg text-text-secondary hover:text-text'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span className="max-w-full truncate px-1">{DATE_ICON_LABELS[iconName]}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {dateError ? <p className="text-xs text-expense">{dateError}</p> : null}

          <div className="flex gap-2">
            {editingDate ? (
              <button
                type="button"
                disabled={deleteDate.isPending}
                onClick={handleDeleteDate}
                className="no-select flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl border border-expense/40 bg-expense-soft px-3.5 text-sm font-medium text-expense active:opacity-80 disabled:opacity-50"
              >
                <Trash2 className="h-4 w-4" />
                <span>Удалить</span>
              </button>
            ) : null}
            <button
              type="submit"
              disabled={createDate.isPending || updateDate.isPending}
              className="no-select min-h-[46px] flex-1 rounded-xl bg-accent px-4 text-sm font-medium text-accent-fg active:opacity-90 disabled:opacity-50"
            >
              {createDate.isPending || updateDate.isPending
                ? 'Сохраняем...'
                : editingDate
                  ? 'Сохранить'
                  : 'Добавить дату'}
            </button>
          </div>
        </form>
      </AdaptiveOverlay>
    </div>
  );
}
