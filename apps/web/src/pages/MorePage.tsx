/**
 * Компактная вкладка «Ещё» (`/more`):
 * - Кликабельная карточка профиля → подэкран `/more/profile` («Профиль и безопасность»);
 * - На мобильном — сетка 2×2 («Счета», «Категории», «Цели», «Аналитика»);
 * - Единая карточка «Настройки» (оформление, haptics при поддержке устройства, шторка Push, FAQ);
 * - Компактный футер статуса API/WS и проверки обновлений.
 */
import * as Switch from '@radix-ui/react-switch';
import {
  BarChart3,
  Bell,
  BellRing,
  ChevronDown,
  ChevronRight,
  HelpCircle,
  RefreshCw,
  ShieldCheck,
  Tag,
  Target,
  Vibrate,
  Wallet,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AdaptiveOverlay } from '../components/AdaptiveOverlay';
import { InstallPwaCard } from '../components/InstallPwaCard';
import { PushSettingsCard } from '../components/PushSettingsCard';
import { ThemeSelector } from '../components/ThemeSelector';
import { useMeQuery, useSessionsQuery, useUpdateProfileMutation } from '../hooks/useAuth';
import { useHealthQuery } from '../hooks/useHealth';
import { useLayoutMode } from '../hooks/useLayoutMode';
import { usePushStateQuery } from '../hooks/usePush';
import { usePwaInstall } from '../hooks/usePwaInstall';
import {
  applyAppUpdate,
  checkForAppUpdate,
  CLIENT_APP_VERSION,
  useAppUpdateStore,
} from '../lib/appUpdate';
import { supportsHaptics, triggerHaptic } from '../lib/haptics';
import {
  getCurrentBrowserSubscription,
  getNotificationPermission,
  isIosDevice,
  isWebPushSupported,
} from '../lib/push';
import { usePreferencesStore } from '../store/preferences';
import { useRealtimeStore } from '../store/realtime';

const MOBILE_FINANCE_TILES = [
  { to: '/accounts', label: 'Счета', icon: Wallet, tint: 'bg-accent-soft text-accent' },
  { to: '/categories', label: 'Категории', icon: Tag, tint: 'bg-warning-soft text-warning' },
  { to: '/goals', label: 'Цели', icon: Target, tint: 'bg-income-soft text-income' },
  { to: '/analytics', label: 'Аналитика', icon: BarChart3, tint: 'bg-surface-subtle text-text' },
] as const;

export function MorePage() {
  const mode = useLayoutMode();
  const { data: me } = useMeQuery();
  const health = useHealthQuery();
  const { isStandalone } = usePwaInstall();
  const sessionsQuery = useSessionsQuery();
  const pushQuery = usePushStateQuery(true);

  const hapticsEnabled = usePreferencesStore((s) => s.hapticsEnabled);
  const setHapticsEnabled = usePreferencesStore((s) => s.setHapticsEnabled);
  const updateProfile = useUpdateProfileMutation();
  const realtimeStatus = useRealtimeStore((s) => s.status);
  const partnerOnline = useRealtimeStore((s) => s.partnerOnline);
  const hasVibration = supportsHaptics();

  const updateAvailable = useAppUpdateStore((s) => s.updateKey !== null);
  const isApplyingUpdate = useAppUpdateStore((s) => s.isApplying);
  const isCheckingUpdate = useAppUpdateStore((s) => s.isChecking);
  const [manualCheckHint, setManualCheckHint] = useState<string | null>(null);
  const [pushSheetOpen, setPushSheetOpen] = useState(false);
  const [techOpen, setTechOpen] = useState(false);

  const [localPushEndpoint, setLocalPushEndpoint] = useState<string | null>(null);
  const [pushPermission, setPushPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    getNotificationPermission(),
  );

  const pushSupported = isWebPushSupported();
  const iosNeedsHomeScreen = isIosDevice() && !isStandalone;

  useEffect(() => {
    if (!pushSupported) return;
    let active = true;
    void getCurrentBrowserSubscription().then((sub) => {
      if (!active) return;
      setLocalPushEndpoint(sub?.endpoint ?? null);
      setPushPermission(getNotificationPermission());
    });
    return () => {
      active = false;
    };
  }, [pushSupported, pushSheetOpen, pushQuery.data?.subscriptions.length]);

  const pushData = pushQuery.data;
  const isThisDevicePushRegistered = Boolean(
    localPushEndpoint && pushData?.subscriptions.some((s) => s.endpoint === localPushEndpoint),
  );
  const pushDeviceCount = pushData?.subscriptions.length ?? 0;

  const pushBadge = (() => {
    if (pushQuery.isLoading) return { label: '...', active: false };
    if (!pushData?.configured) return { label: 'Не настроены', active: false };
    if (iosNeedsHomeScreen) return { label: 'На экран «Домой»', active: false };
    if (!pushSupported) return { label: 'Не подд.', active: false };
    if (pushPermission === 'denied') return { label: 'Заблокированы', active: false };
    if (isThisDevicePushRegistered) return { label: 'Включены', active: true };
    if (pushDeviceCount > 0) return { label: `Другое устр. (${pushDeviceCount})`, active: false };
    return { label: 'Выключены', active: false };
  })();

  const securityBadges: string[] = [];
  if (me?.user.passkeyCount) securityBadges.push('Биометрия');
  if (me?.user.hasPin) securityBadges.push('PIN');
  if (sessionsQuery.data) securityBadges.push(`${sessionsQuery.data.sessions.length} устр.`);

  return (
    <>
      <div className="space-y-3.5">
        {/* Clickable Profile & Security entry card */}
        {me ? (
          <Link
            to="/more/profile"
            onClick={() => triggerHaptic(8)}
            className="no-select group flex items-center justify-between gap-3 rounded-card border border-border bg-surface p-3.5 transition-colors hover:border-accent/50 active:bg-surface-subtle"
          >
            <div className="flex min-w-0 items-center gap-3">
              <div
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-lg font-semibold text-white"
                style={{ backgroundColor: me.user.avatarColor }}
              >
                {me.user.name.slice(0, 1).toUpperCase()}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="truncate text-[15px] font-semibold text-text">
                    {me.user.name}
                  </span>
                  {me.partner ? (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-surface-subtle px-2 py-0.5 text-[10px] font-medium text-text-secondary">
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          partnerOnline
                            ? 'bg-income'
                            : realtimeStatus === 'connected'
                              ? 'bg-border-strong'
                              : 'bg-warning'
                        }`}
                      />
                      <span>
                        {me.partner.name}
                        {partnerOnline ? ' в сети' : ''}
                      </span>
                    </span>
                  ) : null}
                </div>
                <div className="truncate text-xs text-text-muted">{me.user.email}</div>
                <div className="mt-1 flex items-center gap-1.5 text-[11px] font-medium text-text-secondary">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-accent" />
                  <span className="truncate">
                    {securityBadges.length > 0
                      ? `Профиль · ${securityBadges.join(' · ')}`
                      : 'Профиль и безопасность'}
                  </span>
                </div>
              </div>
            </div>
            <ChevronRight className="h-4 w-4 shrink-0 text-text-muted transition-transform group-hover:translate-x-0.5" />
          </Link>
        ) : null}

        {/* Mobile-only compact 2x2 finance navigation grid */}
        {mode === 'mobile' ? (
          <section aria-label="Разделы финансов" className="grid grid-cols-2 gap-2.5">
            {MOBILE_FINANCE_TILES.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  onClick={() => triggerHaptic(8)}
                  className="no-select flex items-center gap-2.5 rounded-card border border-border bg-surface px-3.5 py-3 transition-colors active:bg-surface-subtle"
                >
                  <span
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${item.tint}`}
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                  <span className="truncate text-sm font-medium text-text">{item.label}</span>
                </Link>
              );
            })}
          </section>
        ) : null}

        {/* PWA installation banner (auto-hidden when already installed) */}
        <InstallPwaCard />

        {/* Unified compact Settings card */}
        <section className="overflow-hidden rounded-card border border-border bg-surface">
          {/* Theme */}
          <div className="border-b border-border p-3.5">
            <h2 className="mb-2.5 text-xs font-semibold uppercase tracking-wide text-text-muted">
              Оформление
            </h2>
            <ThemeSelector />
          </div>

          {/* Haptics (hidden on iOS / devices without vibration) */}
          {hasVibration ? (
            <div className="flex min-h-[52px] items-center justify-between gap-3 border-b border-border px-3.5 py-2.5">
              <div className="flex min-w-0 items-center gap-2.5">
                <Vibrate className="h-4 w-4 shrink-0 text-text-secondary" />
                <div className="min-w-0">
                  <div className="text-sm font-medium text-text">Тактильный отклик</div>
                  <div className="text-[11px] text-text-muted">Лёгкая вибрация при нажатиях</div>
                </div>
              </div>
              <Switch.Root
                aria-label="Тактильный отклик"
                checked={hapticsEnabled}
                onCheckedChange={(checked) => {
                  setHapticsEnabled(checked);
                  if (checked) triggerHaptic(12);
                  updateProfile.mutate({ hapticsEnabled: checked });
                }}
                className="no-select relative h-7 w-12 shrink-0 cursor-pointer rounded-full bg-border-strong transition-colors data-[state=checked]:bg-accent"
              >
                <Switch.Thumb className="block h-5 w-5 translate-x-1 rounded-full bg-white shadow transition-transform data-[state=checked]:translate-x-6" />
              </Switch.Root>
            </div>
          ) : null}

          {/* Push notifications row -> opens AdaptiveOverlay */}
          <button
            type="button"
            onClick={() => {
              triggerHaptic(8);
              setPushSheetOpen(true);
            }}
            className={`no-select flex min-h-[52px] w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left active:bg-surface-subtle ${
              mode === 'mobile' ? 'border-b border-border' : ''
            }`}
          >
            <span className="flex min-w-0 items-center gap-2.5">
              {isThisDevicePushRegistered ? (
                <BellRing className="h-4 w-4 shrink-0 text-accent" />
              ) : (
                <Bell className="h-4 w-4 shrink-0 text-text-secondary" />
              )}
              <span className="truncate text-sm font-medium text-text">Push-уведомления</span>
            </span>
            <span className="flex shrink-0 items-center gap-1.5">
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                  pushBadge.active
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : 'bg-surface-subtle text-text-muted'
                }`}
              >
                {pushBadge.label}
              </span>
              <ChevronRight className="h-4 w-4 text-text-muted" />
            </span>
          </button>

          {/* FAQ link (on desktop FAQ is already in sidebar) */}
          {mode === 'mobile' ? (
            <Link
              to="/faq"
              onClick={() => triggerHaptic(8)}
              className="no-select flex min-h-[52px] items-center justify-between gap-3 px-3.5 py-2.5 active:bg-surface-subtle"
            >
              <span className="flex items-center gap-2.5">
                <HelpCircle className="h-4 w-4 shrink-0 text-text-secondary" />
                <span className="text-sm font-medium text-text">Частые вопросы (FAQ)</span>
              </span>
              <ChevronRight className="h-4 w-4 text-text-muted" />
            </Link>
          ) : null}
        </section>

        {/* Compact system & update footer */}
        <section className="rounded-card border border-border bg-surface px-3.5 py-2.5">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setTechOpen((v) => !v)}
              aria-expanded={techOpen}
              className="no-select flex min-w-0 items-center gap-1.5 text-left text-xs text-text-muted hover:text-text"
            >
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${
                  health.isSuccess ? 'bg-income' : health.isError ? 'bg-expense' : 'bg-warning'
                }`}
              />
              <span className="truncate font-medium">
                v{CLIENT_APP_VERSION} ·{' '}
                {health.isSuccess ? 'API OK' : health.isError ? 'Нет связи' : 'Проверка…'}
              </span>
              <ChevronDown
                className={`h-3.5 w-3.5 shrink-0 transition-transform ${techOpen ? 'rotate-180' : ''}`}
              />
            </button>

            {updateAvailable ? (
              <button
                type="button"
                disabled={isApplyingUpdate}
                onClick={() => {
                  triggerHaptic(10);
                  void applyAppUpdate();
                }}
                className="no-select inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-lg bg-accent px-3 text-xs font-semibold text-accent-fg active:scale-[0.98] disabled:opacity-60"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isApplyingUpdate ? 'animate-spin' : ''}`} />
                <span>{isApplyingUpdate ? 'Обновляем…' : 'Обновить'}</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={isCheckingUpdate}
                onClick={() => {
                  triggerHaptic(6);
                  setManualCheckHint(null);
                  void checkForAppUpdate({ force: true }).then((result) => {
                    if (result === 'up-to-date') {
                      setManualCheckHint('Актуально');
                      setTimeout(() => setManualCheckHint(null), 4000);
                    } else if (result === 'error') {
                      setManualCheckHint('Ошибка');
                      setTimeout(() => setManualCheckHint(null), 4000);
                    }
                  });
                }}
                className="no-select inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-lg border border-border bg-bg px-2.5 text-xs font-medium text-text-secondary hover:text-text active:scale-[0.98] disabled:opacity-60"
              >
                <RefreshCw className={`h-3 w-3 ${isCheckingUpdate ? 'animate-spin' : ''}`} />
                <span>{isCheckingUpdate ? 'Проверка…' : (manualCheckHint ?? 'Обновления')}</span>
              </button>
            )}
          </div>

          {techOpen ? (
            <dl className="mt-2.5 grid grid-cols-2 gap-x-4 gap-y-1.5 border-t border-border pt-2.5 text-[11px]">
              <dt className="text-text-muted">Сервер API</dt>
              <dd className="text-right font-medium text-text">
                {health.isSuccess ? `v${health.data.version}` : health.isError ? 'Недоступен' : '—'}
              </dd>
              <dt className="text-text-muted">Синхронизация</dt>
              <dd className="text-right font-medium text-text">
                {realtimeStatus === 'connected'
                  ? 'WebSocket онлайн'
                  : realtimeStatus === 'connecting'
                    ? 'Подключение…'
                    : 'Оффлайн'}
              </dd>
              <dt className="text-text-muted">Режим запуска</dt>
              <dd className="text-right font-medium text-text">
                {isStandalone ? 'Установленная PWA' : 'Браузер'}
              </dd>
            </dl>
          ) : null}
        </section>
      </div>

      {/* Push notifications sheet */}
      <AdaptiveOverlay
        open={pushSheetOpen}
        onOpenChange={setPushSheetOpen}
        title="Push-уведомления"
        description="События партнёра и мягкие напоминания на экране блокировки"
      >
        <PushSettingsCard embedded />
      </AdaptiveOverlay>
    </>
  );
}

export default MorePage;
