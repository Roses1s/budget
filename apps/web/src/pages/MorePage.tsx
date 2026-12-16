import * as Switch from '@radix-ui/react-switch';
import {
  BarChart3,
  CheckCircle2,
  ChevronRight,
  HelpCircle,
  KeyRound,
  LogOut,
  Mail,
  Monitor,
  Pencil,
  RefreshCw,
  Server,
  ShieldAlert,
  Smartphone,
  Tag,
  Target,
  Vibrate,
  Wallet,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AdaptiveOverlay } from '../components/AdaptiveOverlay';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { InstallPwaCard } from '../components/InstallPwaCard';
import { PushSettingsCard } from '../components/PushSettingsCard';
import { SecurityAccessCard } from '../components/SecurityAccessCard';
import { ThemeSelector } from '../components/ThemeSelector';
import {
  useChangeEmailMutation,
  useChangePasswordMutation,
  useLogoutAllMutation,
  useLogoutMutation,
  useMeQuery,
  useRevokeSessionMutation,
  useSessionsQuery,
  useUpdateProfileMutation,
} from '../hooks/useAuth';
import { useHealthQuery } from '../hooks/useHealth';
import { useLayoutMode } from '../hooks/useLayoutMode';
import { usePwaInstall } from '../hooks/usePwaInstall';
import {
  applyAppUpdate,
  checkForAppUpdate,
  CLIENT_APP_VERSION,
  useAppUpdateStore,
} from '../lib/appUpdate';
import { supportsHaptics, triggerHaptic } from '../lib/haptics';
import { COLOR_PALETTE } from '../lib/icons';
import { usePreferencesStore } from '../store/preferences';
import { useRealtimeStore } from '../store/realtime';

function parseDeviceLabel(ua: string): { label: string; isMobile: boolean } {
  const raw = ua || '';
  const isIphone = /iPhone/i.test(raw);
  const isIpad = /iPad/i.test(raw);
  const isAndroid = /Android/i.test(raw);
  const isWindows = /Windows/i.test(raw);
  const isMac = /Macintosh|Mac OS X/i.test(raw) && !isIphone && !isIpad;
  const isLinux = /Linux/i.test(raw) && !isAndroid;

  const os = isIphone
    ? 'iPhone'
    : isIpad
      ? 'iPad'
      : isAndroid
        ? 'Android'
        : isWindows
          ? 'Windows'
          : isMac
            ? 'macOS'
            : isLinux
              ? 'Linux'
              : 'Устройство';

  const browser = /SamsungBrowser/i.test(raw)
    ? 'Samsung Internet'
    : /YaBrowser/i.test(raw)
      ? 'Яндекс Браузер'
      : /Edg\//i.test(raw)
        ? 'Edge'
        : /OPR\/|Opera/i.test(raw)
          ? 'Opera'
          : /Firefox|FxiOS/i.test(raw)
            ? 'Firefox'
            : /Chrome|CriOS/i.test(raw)
              ? 'Chrome'
              : /Safari/i.test(raw)
                ? 'Safari'
                : '';

  return {
    label: browser ? `${os} · ${browser}` : os,
    isMobile: isIphone || isAndroid || /Mobile/i.test(raw),
  };
}

function formatSessionTime(ts: number): string {
  const date = new Date(ts);
  const now = new Date();
  const isSameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  const time = date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  if (isSameDay) return `сегодня, ${time}`;

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday =
    date.getFullYear() === yesterday.getFullYear() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getDate() === yesterday.getDate();
  if (isYesterday) return `вчера, ${time}`;

  const dayMonth = date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
  return `${dayMonth}, ${time}`;
}

export function MorePage() {
  const mode = useLayoutMode();
  const { data: me } = useMeQuery();
  const health = useHealthQuery();
  const { isStandalone } = usePwaInstall();

  const hapticsEnabled = usePreferencesStore((s) => s.hapticsEnabled);
  const setHapticsEnabled = usePreferencesStore((s) => s.setHapticsEnabled);
  const realtimeStatus = useRealtimeStore((s) => s.status);
  const partnerOnline = useRealtimeStore((s) => s.partnerOnline);
  const hasVibration = supportsHaptics();
  const updateAvailable = useAppUpdateStore((s) => s.updateKey !== null);
  const isApplyingUpdate = useAppUpdateStore((s) => s.isApplying);
  const isCheckingUpdate = useAppUpdateStore((s) => s.isChecking);
  const [manualCheckHint, setManualCheckHint] = useState<string | null>(null);

  const updateProfile = useUpdateProfileMutation();
  const changeEmail = useChangeEmailMutation();
  const changePassword = useChangePasswordMutation();
  const logoutMut = useLogoutMutation();
  const logoutAllMut = useLogoutAllMutation();
  const sessionsQuery = useSessionsQuery();
  const revokeSession = useRevokeSessionMutation();

  // Profile edit overlay
  const [profileOpen, setProfileOpen] = useState(false);
  const [nameInput, setNameInput] = useState('');
  const [avatarColorInput, setAvatarColorInput] = useState('#2563eb');
  const [profileError, setProfileError] = useState<string | null>(null);

  // Email change overlay
  const [emailOpen, setEmailOpen] = useState(false);
  const [newEmailInput, setNewEmailInput] = useState('');
  const [emailPasswordInput, setEmailPasswordInput] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [emailSuccess, setEmailSuccess] = useState(false);

  // Password change overlay
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSuccess, setPasswordSuccess] = useState(false);

  // Logout all confirm
  const [logoutAllOpen, setLogoutAllOpen] = useState(false);

  const openProfileEdit = () => {
    if (!me) return;
    setNameInput(me.user.name);
    setAvatarColorInput(me.user.avatarColor);
    setProfileError(null);
    setProfileOpen(true);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = nameInput.trim();
    if (!trimmed) {
      setProfileError('Введите имя');
      return;
    }
    setProfileError(null);
    try {
      await updateProfile.mutateAsync({ name: trimmed, avatarColor: avatarColorInput });
      triggerHaptic(12);
      setProfileOpen(false);
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Не удалось обновить профиль');
    }
  };

  const openEmailOverlay = () => {
    setNewEmailInput(me?.user.email ?? '');
    setEmailPasswordInput('');
    setEmailError(null);
    setEmailSuccess(false);
    setEmailOpen(true);
  };

  const handleSaveEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setEmailError(null);
    setEmailSuccess(false);

    const trimmed = newEmailInput.trim();
    if (!trimmed) {
      setEmailError('Введите новую почту');
      return;
    }
    if (!emailPasswordInput) {
      setEmailError('Введите текущий пароль для подтверждения');
      return;
    }

    try {
      await changeEmail.mutateAsync({ newEmail: trimmed, currentPassword: emailPasswordInput });
      triggerHaptic(12);
      setEmailPasswordInput('');
      setEmailSuccess(true);
    } catch (err) {
      setEmailError(err instanceof Error ? err.message : 'Не удалось изменить почту');
    }
  };

  const openPasswordOverlay = () => {
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setPasswordError(null);
    setPasswordSuccess(false);
    setPasswordOpen(true);
  };

  const handleSavePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    setPasswordSuccess(false);

    if (newPassword.length < 8) {
      setPasswordError('Новый пароль должен содержать минимум 8 символов');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('Новые пароли не совпадают');
      return;
    }

    try {
      await changePassword.mutateAsync({ currentPassword, newPassword });
      triggerHaptic(12);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordSuccess(true);
    } catch (err) {
      setPasswordError(err instanceof Error ? err.message : 'Не удалось сменить пароль');
    }
  };

  return (
    <>
      <div className="space-y-4">
        {/* Profile card */}
        {me ? (
          <section className="rounded-card border border-border bg-surface p-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <div
                  className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-lg font-semibold text-white"
                  style={{ backgroundColor: me.user.avatarColor }}
                >
                  {me.user.name.slice(0, 1).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <div className="truncate text-base font-semibold text-text">{me.user.name}</div>
                  <div className="truncate text-xs text-text-muted">{me.user.email}</div>
                  {me.partner ? (
                    <div className="mt-0.5 flex items-center gap-1.5 truncate text-[11px] text-text-secondary">
                      <span
                        className={`inline-block h-1.5 w-1.5 shrink-0 rounded-full ${
                          partnerOnline
                            ? 'bg-income'
                            : realtimeStatus === 'connected'
                              ? 'bg-border-strong'
                              : 'bg-warning'
                        }`}
                      />
                      <span className="truncate">
                        {me.partner.name}
                        {partnerOnline ? ' · в сети' : ''}
                      </span>
                    </div>
                  ) : null}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(8);
                  openProfileEdit();
                }}
                aria-label="Редактировать профиль"
                className="no-select flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border bg-bg text-text-secondary active:bg-surface-subtle"
              >
                <Pencil className="h-4 w-4" />
              </button>
            </div>
          </section>
        ) : null}

        {/* Mobile-only navigation links to Accounts / Categories / Goals / Analytics */}
        {mode === 'mobile' ? (
          <section className="overflow-hidden rounded-card border border-border bg-surface">
            {[
              { to: '/accounts', label: 'Счета', icon: Wallet },
              { to: '/categories', label: 'Категории', icon: Tag },
              { to: '/goals', label: 'Цели (накопления)', icon: Target },
              { to: '/analytics', label: 'Аналитика', icon: BarChart3 },
            ].map((item, idx) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  onClick={() => triggerHaptic(8)}
                  className={`no-select flex min-h-[52px] items-center justify-between px-4 active:bg-surface-subtle ${
                    idx > 0 ? 'border-t border-border' : ''
                  }`}
                >
                  <span className="flex items-center gap-3 text-sm font-medium text-text">
                    <Icon className="h-4 w-4 text-accent" />
                    {item.label}
                  </span>
                  <ChevronRight className="h-4 w-4 text-text-muted" />
                </Link>
              );
            })}
          </section>
        ) : null}

        {/* PWA Install card (Android button or iOS Safari guide; hidden in standalone) */}
        <InstallPwaCard />

        {/* Native Web Push notifications (VAPID) */}
        <PushSettingsCard />

        {/* Theme selector */}
        <section className="rounded-card border border-border bg-surface p-4">
          <h2 className="text-sm font-semibold text-text">Оформление</h2>
          <p className="mt-0.5 text-xs text-text-muted">
            Сохраняется в профиле и применяется без мигания при запуске.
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
                updateProfile.mutate({ hapticsEnabled: checked });
                if (checked) triggerHaptic(12);
              }}
              aria-label="Тактильный отклик"
              className="no-select relative h-7 w-12 shrink-0 rounded-full border border-border bg-surface-subtle transition-colors data-[state=checked]:border-accent data-[state=checked]:bg-accent disabled:opacity-40"
            >
              <Switch.Thumb className="block h-5 w-5 translate-x-1 rounded-full bg-white shadow transition-transform data-[state=checked]:translate-x-6" />
            </Switch.Root>
          </div>
        </section>

        {/* FAQ link (visible on both mobile and desktop) */}
        <section className="overflow-hidden rounded-card border border-border bg-surface">
          <Link
            to="/faq"
            onClick={() => triggerHaptic(8)}
            className="no-select flex min-h-[52px] items-center justify-between px-4 active:bg-surface-subtle"
          >
            <span className="flex items-center gap-3 text-sm font-medium text-text">
              <HelpCircle className="h-4 w-4 text-accent" />
              FAQ — Частые вопросы
            </span>
            <ChevronRight className="h-4 w-4 text-text-muted" />
          </Link>
        </section>

        {/* Security & Sessions */}
        <section className="overflow-hidden rounded-card border border-border bg-surface">
          <button
            type="button"
            onClick={() => {
              triggerHaptic(8);
              openEmailOverlay();
            }}
            className="no-select flex min-h-[52px] w-full items-center justify-between gap-2 border-b border-border px-4 text-left active:bg-surface-subtle"
          >
            <span className="flex shrink-0 items-center gap-3 text-sm font-medium text-text">
              <Mail className="h-4 w-4 text-text-secondary" />
              Сменить почту
            </span>
            <span className="flex min-w-0 items-center gap-1.5">
              {me ? (
                <span className="truncate text-xs text-text-muted">{me.user.email}</span>
              ) : null}
              <ChevronRight className="h-4 w-4 shrink-0 text-text-muted" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              triggerHaptic(8);
              openPasswordOverlay();
            }}
            className="no-select flex min-h-[52px] w-full items-center justify-between border-b border-border px-4 text-left active:bg-surface-subtle"
          >
            <span className="flex items-center gap-3 text-sm font-medium text-text">
              <KeyRound className="h-4 w-4 text-text-secondary" />
              Сменить пароль
            </span>
            <ChevronRight className="h-4 w-4 text-text-muted" />
          </button>

          <button
            type="button"
            disabled={logoutMut.isPending}
            onClick={() => {
              triggerHaptic(10);
              logoutMut.mutate();
            }}
            className="no-select flex min-h-[52px] w-full items-center justify-between border-b border-border px-4 text-left active:bg-surface-subtle"
          >
            <span className="flex items-center gap-3 text-sm font-medium text-text">
              <LogOut className="h-4 w-4 text-text-secondary" />
              {logoutMut.isPending ? 'Выход...' : 'Выйти на этом устройстве'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              triggerHaptic(10);
              setLogoutAllOpen(true);
            }}
            className="no-select flex min-h-[52px] w-full items-center justify-between px-4 text-left active:bg-expense-soft"
          >
            <span className="flex items-center gap-3 text-sm font-medium text-expense">
              <ShieldAlert className="h-4 w-4" />
              Выйти со всех устройств
            </span>
          </button>
        </section>

        {/* Biometrics (Face ID / Fingerprint) & 4-digit PIN App Lock */}
        {me?.user ? <SecurityAccessCard user={me.user} /> : null}

        {/* Active devices / sessions */}
        <section className="rounded-card border border-border bg-surface p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-text">Активные устройства</h2>
            {sessionsQuery.data ? (
              <span className="tabular-nums text-xs text-text-muted">
                {sessionsQuery.data.sessions.length}
              </span>
            ) : null}
          </div>
          <p className="mt-0.5 text-xs text-text-muted">
            Все браузеры и телефоны, где сейчас открыт ваш аккаунт.
          </p>

          <div className="mt-3 divide-y divide-border">
            {sessionsQuery.isLoading ? (
              <div className="py-2 text-xs text-text-muted">Загрузка устройств...</div>
            ) : sessionsQuery.data && sessionsQuery.data.sessions.length > 0 ? (
              sessionsQuery.data.sessions.map((session) => {
                const { label, isMobile } = parseDeviceLabel(session.userAgent);
                const DeviceIcon = isMobile ? Smartphone : Monitor;
                return (
                  <div
                    key={session.id}
                    className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface-subtle text-text-secondary">
                        <DeviceIcon className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-sm font-medium text-text">{label}</span>
                          {session.isCurrent ? (
                            <span className="shrink-0 rounded-full bg-income-soft px-2 py-0.5 text-[10px] font-semibold text-income">
                              Это устройство
                            </span>
                          ) : null}
                        </div>
                        <div className="truncate text-xs text-text-muted">
                          Активность: {formatSessionTime(session.lastSeenAt)}
                        </div>
                      </div>
                    </div>

                    {!session.isCurrent ? (
                      <button
                        type="button"
                        disabled={revokeSession.isPending}
                        onClick={() => {
                          triggerHaptic(8);
                          revokeSession.mutate(session.id);
                        }}
                        aria-label={`Завершить сессию ${label}`}
                        className="no-select inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-lg border border-border px-2.5 text-xs font-medium text-expense active:bg-expense-soft disabled:opacity-45"
                      >
                        <X className="h-3.5 w-3.5" />
                        <span>Выйти</span>
                      </button>
                    ) : null}
                  </div>
                );
              })
            ) : (
              <div className="py-2 text-xs text-text-muted">Нет активных сессий.</div>
            )}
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
            <dt className="text-text-muted">Версия приложения</dt>
            <dd className="text-right font-medium text-text">v{CLIENT_APP_VERSION}</dd>
          </dl>

          <div className="mt-3 border-t border-border pt-3">
            {updateAvailable ? (
              <button
                type="button"
                disabled={isApplyingUpdate}
                onClick={() => {
                  triggerHaptic(10);
                  void applyAppUpdate();
                }}
                className="no-select flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl bg-accent px-3.5 text-xs font-semibold text-accent-fg active:scale-[0.98] disabled:opacity-60"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isApplyingUpdate ? 'animate-spin' : ''}`} />
                <span>{isApplyingUpdate ? 'Обновляем…' : 'Обновить приложение'}</span>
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
                      setManualCheckHint('У вас актуальная версия');
                      setTimeout(() => setManualCheckHint(null), 4000);
                    } else if (result === 'error') {
                      setManualCheckHint('Не удалось проверить обновления');
                      setTimeout(() => setManualCheckHint(null), 4000);
                    }
                  });
                }}
                className="no-select flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl border border-border bg-bg px-3.5 text-xs font-medium text-text-secondary hover:text-text active:scale-[0.98] disabled:opacity-60"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isCheckingUpdate ? 'animate-spin' : ''}`} />
                <span>
                  {isCheckingUpdate ? 'Проверяем…' : (manualCheckHint ?? 'Проверить обновления')}
                </span>
              </button>
            )}
          </div>
        </section>
      </div>

      {/* Edit profile overlay */}
      <AdaptiveOverlay
        open={profileOpen}
        onOpenChange={setProfileOpen}
        title="Редактировать профиль"
        footer={
          <button
            type="submit"
            form="profile-edit-form"
            disabled={updateProfile.isPending || !nameInput.trim()}
            className="no-select flex min-h-[48px] w-full items-center justify-center rounded-xl bg-accent px-4 text-[15px] font-medium text-accent-fg active:opacity-90 disabled:opacity-45"
          >
            {updateProfile.isPending ? 'Сохранение...' : 'Сохранить'}
          </button>
        }
      >
        <form
          id="profile-edit-form"
          onSubmit={(e) => void handleSaveProfile(e)}
          className="space-y-4"
        >
          <div>
            <label htmlFor="prof-name" className="block text-xs font-medium text-text-secondary">
              Имя
            </label>
            <input
              id="prof-name"
              type="text"
              maxLength={40}
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-border bg-bg px-3.5 py-2.5 text-text outline-none focus:border-accent"
            />
          </div>

          <div>
            <span className="block text-xs font-medium text-text-secondary">Цвет аватара</span>
            <div className="mt-2 flex flex-wrap gap-2">
              {COLOR_PALETTE.map((c) => {
                const active = avatarColorInput.toLowerCase() === c.toLowerCase();
                return (
                  <button
                    key={c}
                    type="button"
                    aria-label={`Цвет ${c}`}
                    onClick={() => {
                      triggerHaptic(6);
                      setAvatarColorInput(c);
                    }}
                    className={`no-select h-9 w-9 rounded-full transition-transform ${
                      active ? 'scale-110 ring-2 ring-text ring-offset-2 ring-offset-surface' : ''
                    }`}
                    style={{ backgroundColor: c }}
                  />
                );
              })}
            </div>
          </div>

          {profileError ? (
            <div className="rounded-xl bg-expense-soft p-3 text-xs font-medium text-expense">
              {profileError}
            </div>
          ) : null}
        </form>
      </AdaptiveOverlay>

      {/* Change email overlay */}
      <AdaptiveOverlay
        open={emailOpen}
        onOpenChange={setEmailOpen}
        title="Смена почты"
        description="Новая почта сразу начнёт использоваться для входа; остальные устройства будут разлогинены"
        footer={
          <button
            type="submit"
            form="email-change-form"
            disabled={changeEmail.isPending || !newEmailInput.trim() || !emailPasswordInput}
            className="no-select flex min-h-[48px] w-full items-center justify-center rounded-xl bg-accent px-4 text-[15px] font-medium text-accent-fg active:opacity-90 disabled:opacity-45"
          >
            {changeEmail.isPending ? 'Сохранение...' : 'Сохранить почту'}
          </button>
        }
      >
        <form
          id="email-change-form"
          onSubmit={(e) => void handleSaveEmail(e)}
          className="space-y-4"
        >
          <div>
            <label htmlFor="email-new" className="block text-xs font-medium text-text-secondary">
              Новая почта (Email)
            </label>
            <input
              id="email-new"
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              value={newEmailInput}
              onChange={(e) => setNewEmailInput(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-border bg-bg px-3.5 py-2.5 text-text outline-none focus:border-accent"
            />
          </div>

          <div>
            <label
              htmlFor="email-password"
              className="block text-xs font-medium text-text-secondary"
            >
              Текущий пароль
            </label>
            <input
              id="email-password"
              type="password"
              autoComplete="current-password"
              value={emailPasswordInput}
              onChange={(e) => setEmailPasswordInput(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-border bg-bg px-3.5 py-2.5 text-text outline-none focus:border-accent"
            />
          </div>

          {emailError ? (
            <div className="rounded-xl bg-expense-soft p-3 text-xs font-medium text-expense">
              {emailError}
            </div>
          ) : null}

          {emailSuccess ? (
            <div className="flex items-center gap-2 rounded-xl bg-income-soft p-3 text-xs font-medium text-income">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              Почта успешно обновлена. Остальные устройства разлогинены.
            </div>
          ) : null}
        </form>
      </AdaptiveOverlay>

      {/* Change password overlay */}
      <AdaptiveOverlay
        open={passwordOpen}
        onOpenChange={setPasswordOpen}
        title="Смена пароля"
        description="Все остальные активные сессии будут завершены автоматически"
        footer={
          <button
            type="submit"
            form="password-change-form"
            disabled={changePassword.isPending || !currentPassword || !newPassword}
            className="no-select flex min-h-[48px] w-full items-center justify-center rounded-xl bg-accent px-4 text-[15px] font-medium text-accent-fg active:opacity-90 disabled:opacity-45"
          >
            {changePassword.isPending ? 'Обновление...' : 'Обновить пароль'}
          </button>
        }
      >
        <form
          id="password-change-form"
          onSubmit={(e) => void handleSavePassword(e)}
          className="space-y-4"
        >
          <div>
            <label htmlFor="pw-current" className="block text-xs font-medium text-text-secondary">
              Текущий пароль
            </label>
            <input
              id="pw-current"
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-border bg-bg px-3.5 py-2.5 text-text outline-none focus:border-accent"
            />
          </div>

          <div>
            <label htmlFor="pw-new" className="block text-xs font-medium text-text-secondary">
              Новый пароль (минимум 8 символов)
            </label>
            <input
              id="pw-new"
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-border bg-bg px-3.5 py-2.5 text-text outline-none focus:border-accent"
            />
          </div>

          <div>
            <label htmlFor="pw-confirm" className="block text-xs font-medium text-text-secondary">
              Повторите новый пароль
            </label>
            <input
              id="pw-confirm"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-border bg-bg px-3.5 py-2.5 text-text outline-none focus:border-accent"
            />
          </div>

          {passwordError ? (
            <div className="rounded-xl bg-expense-soft p-3 text-xs font-medium text-expense">
              {passwordError}
            </div>
          ) : null}

          {passwordSuccess ? (
            <div className="flex items-center gap-2 rounded-xl bg-income-soft p-3 text-xs font-medium text-income">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              Пароль успешно обновлён. Остальные устройства разлогинены.
            </div>
          ) : null}
        </form>
      </AdaptiveOverlay>

      {/* Logout all devices confirmation */}
      <ConfirmDialog
        open={logoutAllOpen}
        onOpenChange={setLogoutAllOpen}
        title="Выйти со всех устройств?"
        description="Все ваши активные сессии (на телефоне и компьютере) будут завершены. Потребуется войти заново."
        confirmLabel="Выйти везде"
        pending={logoutAllMut.isPending}
        onConfirm={() => {
          logoutAllMut.mutate(undefined, {
            onSettled: () => setLogoutAllOpen(false),
          });
        }}
      />
    </>
  );
}
