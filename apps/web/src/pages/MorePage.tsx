import * as Switch from '@radix-ui/react-switch';
import { BarChart3, ChevronRight, Server, Target, Vibrate } from 'lucide-react';
import { Link } from 'react-router-dom';
import { InstallPwaCard } from '../components/InstallPwaCard';
import { ThemeSelector } from '../components/ThemeSelector';
import { useHealthQuery } from '../hooks/useHealth';
import { useLayoutMode } from '../hooks/useLayoutMode';
import { usePwaInstall } from '../hooks/usePwaInstall';
import { supportsHaptics, triggerHaptic } from '../lib/haptics';
import { usePreferencesStore } from '../store/preferences';

export function MorePage() {
  const mode = useLayoutMode();
  const health = useHealthQuery();
  const { isStandalone } = usePwaInstall();
  const hapticsEnabled = usePreferencesStore((s) => s.hapticsEnabled);
  const setHapticsEnabled = usePreferencesStore((s) => s.setHapticsEnabled);
  const hasVibration = supportsHaptics();

  return (
    <div className="space-y-4">
      {/* Mobile-only links to secondary sections */}
      {mode === 'mobile' ? (
        <section className="overflow-hidden rounded-card border border-border bg-surface">
          <Link
            to="/goals"
            onClick={() => triggerHaptic(8)}
            className="no-select flex min-h-[52px] items-center justify-between border-b border-border px-4 active:bg-surface-subtle"
          >
            <span className="flex items-center gap-3 text-sm font-medium text-text">
              <Target className="h-4 w-4 text-accent" />
              Цели (накопления)
            </span>
            <ChevronRight className="h-4 w-4 text-text-muted" />
          </Link>
          <Link
            to="/analytics"
            onClick={() => triggerHaptic(8)}
            className="no-select flex min-h-[52px] items-center justify-between px-4 active:bg-surface-subtle"
          >
            <span className="flex items-center gap-3 text-sm font-medium text-text">
              <BarChart3 className="h-4 w-4 text-accent" />
              Аналитика
            </span>
            <ChevronRight className="h-4 w-4 text-text-muted" />
          </Link>
        </section>
      ) : null}

      {/* PWA Install card (Android button or iOS Safari guide; hidden in standalone) */}
      <InstallPwaCard />

      {/* Theme selector (Light / Dark / System / AMOLED) */}
      <section className="rounded-card border border-border bg-surface p-4">
        <h2 className="text-sm font-semibold text-text">Оформление</h2>
        <p className="mt-0.5 text-xs text-text-muted">
          Выбор сохраняется локально и применяется без мигания при запуске.
        </p>
        <div className="mt-3">
          <ThemeSelector />
        </div>
      </section>

      {/* Haptics switch */}
      <section className="rounded-card border border-border bg-surface p-4">
        <div className="flex items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-surface-subtle text-text-secondary">
              <Vibrate className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-medium text-text">Тактильный отклик</div>
              <div className="text-xs text-text-muted">
                {hasVibration
                  ? 'Короткая вибрация при ключевых действиях (Android)'
                  : 'Не поддерживается этим браузером (например, iOS Safari)'}
              </div>
            </div>
          </div>

          <Switch.Root
            checked={hapticsEnabled && hasVibration}
            disabled={!hasVibration}
            onCheckedChange={(checked) => {
              setHapticsEnabled(checked);
              if (checked) triggerHaptic(12);
            }}
            aria-label="Тактильный отклик"
            className="no-select relative h-7 w-12 shrink-0 rounded-full border border-border bg-surface-subtle transition-colors data-[state=checked]:border-accent data-[state=checked]:bg-accent disabled:opacity-40"
          >
            <Switch.Thumb className="block h-5 w-5 translate-x-1 rounded-full bg-white shadow transition-transform data-[state=checked]:translate-x-6" />
          </Switch.Root>
        </div>
      </section>

      {/* System / API diagnostics */}
      <section className="rounded-card border border-border bg-surface p-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-text">
          <Server className="h-4 w-4 text-text-secondary" />
          <span>Статус системы</span>
        </div>
        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
          <dt className="text-text-muted">API (/api/health)</dt>
          <dd className="text-right font-medium text-text">
            {health.isSuccess
              ? `OK · v${health.data.version}`
              : health.isError
                ? 'Недоступен'
                : 'Проверка...'}
          </dd>
          <dt className="text-text-muted">Режим запуска</dt>
          <dd className="text-right font-medium text-text">
            {isStandalone ? 'Установленная PWA' : 'Браузер'}
          </dd>
          <dt className="text-text-muted">Интерфейс</dt>
          <dd className="text-right font-medium text-text">
            {mode === 'mobile' ? 'Мобильный' : mode === 'tablet' ? 'Планшет' : 'Десктоп'}
          </dd>
        </dl>
      </section>
    </div>
  );
}
