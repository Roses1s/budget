/**
 * Карточка настроек входа и защиты приложения («Ещё → Профиль и безопасность»):
 * - Привязка / переименование / удаление Passkeys (Face ID, Touch ID, отпечаток Android);
 * - Установка / смена / отключение 4-значного код-пароля (PIN);
 * - Таймер автоблокировки (per-device) и автопредложение биометрии.
 */
import { type AppLockTimeout, type PasskeyDto, type UserDto } from '@budget/shared';
import {
  Check,
  Fingerprint,
  KeyRound,
  Loader2,
  Lock,
  Pencil,
  Plus,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';
import {
  useDeletePasskeyMutation,
  usePasskeysQuery,
  useRegisterPasskeyMutation,
  useRemovePinMutation,
  useRenamePasskeyMutation,
  useSetPinMutation,
} from '../hooks/useSecurity';
import { triggerHaptic } from '../lib/haptics';
import {
  isMobileBiometricSupported,
  isWebAuthnSupported,
  WebAuthnCancelledError,
} from '../lib/webauthn';
import { useAppLockStore } from '../store/appLock';
import { AdaptiveOverlay } from './AdaptiveOverlay';
import { ConfirmDialog } from './ConfirmDialog';

interface SecurityAccessCardProps {
  user: UserDto;
}

const TIMEOUT_OPTIONS: ReadonlyArray<{ value: AppLockTimeout; label: string }> = [
  { value: 'off', label: 'Выкл' },
  { value: 'immediate', label: 'Сразу' },
  { value: '1m', label: '1 мин' },
  { value: '5m', label: '5 мин' },
];

function formatShortDate(ts: number): string {
  try {
    return new Intl.DateTimeFormat('ru-RU', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ts));
  } catch {
    return '';
  }
}

export function SecurityAccessCard({ user }: SecurityAccessCardProps) {
  const webAuthnSupported = isWebAuthnSupported();
  const canBiometricHere = isMobileBiometricSupported();
  const passkeysQuery = usePasskeysQuery(true);
  const registerPasskeyMut = useRegisterPasskeyMutation();
  const renamePasskeyMut = useRenamePasskeyMutation();
  const deletePasskeyMut = useDeletePasskeyMutation();
  const setPinMut = useSetPinMutation();
  const removePinMut = useRemovePinMutation();

  const lockTimeout = useAppLockStore((s) => s.timeout);
  const autoBiometric = useAppLockStore((s) => s.autoBiometric);
  const setTimeoutOption = useAppLockStore((s) => s.setTimeoutOption);
  const setAutoBiometric = useAppLockStore((s) => s.setAutoBiometric);
  const lockNow = useAppLockStore((s) => s.lockNow);

  const [notice, setNotice] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  // Register Passkey overlay (password-confirmed)
  const [registerKeyOpen, setRegisterKeyOpen] = useState(false);
  const [registerPassword, setRegisterPassword] = useState('');
  const [registerDeviceName, setRegisterDeviceName] = useState('');
  const [registerError, setRegisterError] = useState<string | null>(null);

  // Set/Change PIN overlay
  const [pinOverlayOpen, setPinOverlayOpen] = useState(false);
  const [pinValue, setPinValue] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');
  const [pinPassword, setPinPassword] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);

  // Remove PIN overlay
  const [removePinOpen, setRemovePinOpen] = useState(false);
  const [removePinPassword, setRemovePinPassword] = useState('');
  const [removePinError, setRemovePinError] = useState<string | null>(null);

  // Passkey rename & delete state
  const [renamingKey, setRenamingKey] = useState<PasskeyDto | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [deletingKey, setDeletingKey] = useState<PasskeyDto | null>(null);

  const passkeys = passkeysQuery.data?.passkeys ?? [];
  const hasAnyProtection = user.hasPin || (canBiometricHere && user.passkeyCount > 0);

  const handleRegisterPasskeySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setRegisterError(null);
    setNotice(null);
    if (!registerPassword) {
      setRegisterError('Введите текущий пароль для подтверждения');
      return;
    }
    triggerHaptic(10);
    try {
      const res = await registerPasskeyMut.mutateAsync({
        currentPassword: registerPassword,
        deviceName: registerDeviceName.trim() || undefined,
      });
      triggerHaptic(20);
      // If App Lock was off on this device, turn on a sensible 1m default automatically
      if (lockTimeout === 'off') {
        setTimeoutOption('1m');
      }
      setRegisterKeyOpen(false);
      setRegisterPassword('');
      setRegisterDeviceName('');
      setNotice({
        tone: 'ok',
        text: `Биометрия привязана (${res.passkey.deviceName})`,
      });
    } catch (err) {
      if (err instanceof WebAuthnCancelledError) return;
      setRegisterError(err instanceof Error ? err.message : 'Не удалось привязать биометрию');
    }
  };

  const handleSavePin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinError(null);
    if (!/^\d{4}$/.test(pinValue)) {
      setPinError('Код-пароль должен состоять ровно из 4 цифр');
      return;
    }
    if (pinValue !== pinConfirm) {
      setPinError('Коды не совпадают — проверьте ввод');
      return;
    }
    if (!pinPassword) {
      setPinError('Введите текущий пароль для подтверждения');
      return;
    }

    try {
      await setPinMut.mutateAsync({ pin: pinValue, currentPassword: pinPassword });
      triggerHaptic(20);
      if (lockTimeout === 'off') {
        setTimeoutOption('1m');
      }
      setPinOverlayOpen(false);
      setPinValue('');
      setPinConfirm('');
      setPinPassword('');
      setNotice({
        tone: 'ok',
        text: user.hasPin ? 'Код-пароль обновлён' : 'Код-пароль установлен',
      });
    } catch (err) {
      setPinError(err instanceof Error ? err.message : 'Не удалось сохранить код-пароль');
    }
  };

  const handleRemovePin = async (e: React.FormEvent) => {
    e.preventDefault();
    setRemovePinError(null);
    if (!removePinPassword) {
      setRemovePinError('Введите текущий пароль');
      return;
    }
    try {
      await removePinMut.mutateAsync({ currentPassword: removePinPassword });
      triggerHaptic(12);
      setRemovePinOpen(false);
      setRemovePinPassword('');
      setNotice({ tone: 'ok', text: 'Код-пароль отключён' });
    } catch (err) {
      setRemovePinError(err instanceof Error ? err.message : 'Не удалось отключить код-пароль');
    }
  };

  const handleRenameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renamingKey || !renameDraft.trim()) return;
    try {
      await renamePasskeyMut.mutateAsync({ id: renamingKey.id, deviceName: renameDraft.trim() });
      setRenamingKey(null);
      setRenameDraft('');
    } catch {
      // handled by mutation
    }
  };

  return (
    <section className="rounded-card border border-border bg-surface p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 shrink-0 text-accent" />
          <div>
            <h2 className="text-sm font-semibold text-text">Вход по биометрии и код-паролю</h2>
            <p className="mt-0.5 text-xs text-text-muted">
              Face ID / отпечаток для входа без пароля и 4-значный PIN для блокировки экрана.
            </p>
          </div>
        </div>
      </div>

      {notice ? (
        <div
          className={`mt-3 rounded-xl px-3 py-2 text-xs font-medium ${
            notice.tone === 'ok' ? 'bg-income-soft text-income' : 'bg-expense-soft text-expense'
          }`}
        >
          {notice.text}
        </div>
      ) : null}

      {/* 1. Passkeys (Face ID / Fingerprint) */}
      <div className="mt-4 space-y-2.5 border-t border-border pt-3.5">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-text">
            <Fingerprint className="h-3.5 w-3.5 text-accent" />
            <span>Face ID / Отпечаток (Passkey)</span>
          </span>
          {canBiometricHere ? (
            <button
              type="button"
              disabled={registerPasskeyMut.isPending}
              onClick={() => {
                triggerHaptic(8);
                setRegisterPassword('');
                setRegisterDeviceName('');
                setRegisterError(null);
                setRegisterKeyOpen(true);
              }}
              className="no-select inline-flex h-8 items-center gap-1 rounded-lg bg-accent px-2.5 text-xs font-semibold text-accent-fg hover:opacity-95 disabled:opacity-50"
            >
              {registerPasskeyMut.isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Plus className="h-3.5 w-3.5" />
              )}
              <span>Привязать</span>
            </button>
          ) : (
            <span className="text-[11px] text-text-muted">
              {webAuthnSupported ? 'Настраивается на телефоне' : 'Не поддерживается браузером'}
            </span>
          )}
        </div>

        {passkeys.length > 0 ? (
          <div className="divide-y divide-border rounded-xl border border-border bg-bg/60">
            {passkeys.map((pk) => (
              <div key={pk.id} className="flex items-center justify-between gap-2 px-3 py-2.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-xs font-medium text-text">{pk.deviceName}</span>
                    {pk.backedUp ? (
                      <span className="shrink-0 rounded-full bg-accent-soft px-1.5 py-0.5 text-[10px] font-medium text-accent">
                        Синхр.
                      </span>
                    ) : null}
                  </div>
                  <div className="text-[11px] text-text-muted">
                    Использован: {formatShortDate(pk.lastUsedAt)}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    aria-label="Переименовать ключ"
                    onClick={() => {
                      setRenamingKey(pk);
                      setRenameDraft(pk.deviceName);
                    }}
                    className="no-select flex h-8 w-8 items-center justify-center rounded-lg text-text-muted hover:bg-surface-subtle hover:text-text"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Удалить ключ"
                    onClick={() => setDeletingKey(pk)}
                    className="no-select flex h-8 w-8 items-center justify-center rounded-lg text-text-muted hover:bg-expense-soft hover:text-expense"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs text-text-muted">
            {canBiometricHere
              ? 'Пока ни одного ключа. Нажмите «Привязать», чтобы входить по Face ID или отпечатку.'
              : 'Пока ни одного ключа. Привязать Face ID или отпечаток можно с телефона.'}
          </p>
        )}
      </div>

      {/* 2. 4-digit PIN */}
      <div className="mt-4 space-y-2 border-t border-border pt-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <KeyRound className="h-3.5 w-3.5 text-accent" />
            <span className="text-xs font-semibold text-text">Код-пароль (4 цифры)</span>
            {user.hasPin ? (
              <span className="inline-flex items-center gap-0.5 rounded-full bg-income-soft px-2 py-0.5 text-[10px] font-semibold text-income">
                <Check className="h-2.5 w-2.5" />
                <span>Задан</span>
              </span>
            ) : null}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setPinValue('');
                setPinConfirm('');
                setPinPassword('');
                setPinError(null);
                setPinOverlayOpen(true);
              }}
              className="no-select rounded-lg border border-border bg-bg px-2.5 py-1.5 text-xs font-medium text-text hover:bg-surface-subtle"
            >
              {user.hasPin ? 'Сменить' : 'Установить'}
            </button>
            {user.hasPin ? (
              <button
                type="button"
                onClick={() => {
                  setRemovePinPassword('');
                  setRemovePinError(null);
                  setRemovePinOpen(true);
                }}
                className="no-select rounded-lg border border-border bg-bg px-2.5 py-1.5 text-xs font-medium text-expense hover:bg-expense-soft"
              >
                Отключить
              </button>
            ) : null}
          </div>
        </div>
        <p className="text-[11px] text-text-muted">
          Хранится в зашифрованном виде на сервере. После 5 неверных попыток сессия сбрасывается.
        </p>
      </div>

      {/* 3. Per-device App Lock settings */}
      {hasAnyProtection ? (
        <div className="mt-4 space-y-3 border-t border-border pt-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-text">
              <Lock className="h-3.5 w-3.5 text-accent" />
              <span>Блокировка на этом устройстве</span>
            </span>
            <button
              type="button"
              onClick={() => {
                triggerHaptic(12);
                lockNow();
              }}
              className="no-select text-xs font-medium text-accent hover:underline"
            >
              Проверить сейчас
            </button>
          </div>

          <div className="grid grid-cols-4 gap-1.5 rounded-xl border border-border bg-bg p-1">
            {TIMEOUT_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  triggerHaptic(6);
                  setTimeoutOption(opt.value);
                }}
                className={`no-select rounded-lg py-1.5 text-xs font-medium transition-colors ${
                  lockTimeout === opt.value
                    ? 'bg-accent text-accent-fg'
                    : 'text-text-secondary hover:text-text'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {canBiometricHere && user.passkeyCount > 0 && lockTimeout !== 'off' ? (
            <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-border bg-bg/60 px-3 py-2 text-xs">
              <span className="text-text-secondary">
                Сразу спрашивать Face ID / отпечаток при открытии
              </span>
              <input
                type="checkbox"
                checked={autoBiometric}
                onChange={(e) => {
                  triggerHaptic(6);
                  setAutoBiometric(e.target.checked);
                }}
                className="h-4 w-4 accent-[var(--color-accent)]"
              />
            </label>
          ) : null}

          <p className="text-[11px] text-text-muted">
            Таймер сохраняется отдельно для каждого устройства — на телефоне можно включить, а на
            компьютере оставить выключенным.
          </p>
        </div>
      ) : null}

      {/* Register Passkey Overlay (password-confirmed) */}
      <AdaptiveOverlay
        open={registerKeyOpen}
        onOpenChange={setRegisterKeyOpen}
        title="Привязать Face ID / отпечаток"
        description="Подтвердите паролем от аккаунта, затем пройдите проверку биометрией на устройстве"
      >
        <form onSubmit={(e) => void handleRegisterPasskeySubmit(e)} className="space-y-3.5">
          {registerError ? (
            <div className="rounded-xl bg-expense-soft px-3 py-2 text-xs font-medium text-expense">
              {registerError}
            </div>
          ) : null}

          <div>
            <label className="block text-xs font-medium text-text-secondary">
              Текущий пароль от аккаунта
            </label>
            <input
              type="password"
              autoComplete="current-password"
              value={registerPassword}
              onChange={(e) => setRegisterPassword(e.target.value)}
              className="mt-1 h-11 w-full rounded-xl border border-border bg-bg px-3.5 text-base text-text outline-none focus:border-accent lg:text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-text-secondary">
              Название устройства (необязательно)
            </label>
            <input
              type="text"
              maxLength={60}
              value={registerDeviceName}
              onChange={(e) => setRegisterDeviceName(e.target.value)}
              placeholder="Например: iPhone Тани"
              className="mt-1 h-11 w-full rounded-xl border border-border bg-bg px-3.5 text-base text-text outline-none focus:border-accent lg:text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={registerPasskeyMut.isPending}
            className="no-select flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-accent text-sm font-semibold text-accent-fg hover:opacity-95 disabled:opacity-50"
          >
            {registerPasskeyMut.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Fingerprint className="h-4 w-4" />
            )}
            <span>{registerPasskeyMut.isPending ? 'Ожидание биометрии...' : 'Продолжить'}</span>
          </button>
        </form>
      </AdaptiveOverlay>

      {/* Set / Change PIN Overlay */}
      <AdaptiveOverlay
        open={pinOverlayOpen}
        onOpenChange={setPinOverlayOpen}
        title={user.hasPin ? 'Сменить код-пароль' : 'Установить код-пароль'}
        description="Введите 4 цифры и подтвердите текущим паролем от аккаунта"
      >
        <form onSubmit={(e) => void handleSavePin(e)} className="space-y-3.5">
          {pinError ? (
            <div className="rounded-xl bg-expense-soft px-3 py-2 text-xs font-medium text-expense">
              {pinError}
            </div>
          ) : null}

          <div>
            <label className="block text-xs font-medium text-text-secondary">
              Новый код-пароль (4 цифры)
            </label>
            <input
              type="password"
              inputMode="numeric"
              pattern="\d{4}"
              maxLength={4}
              autoComplete="new-password"
              value={pinValue}
              onChange={(e) => setPinValue(e.target.value.replace(/\D/g, '').slice(0, 4))}
              placeholder="••••"
              className="mt-1 h-11 w-full rounded-xl border border-border bg-bg px-3.5 text-center text-lg font-bold tracking-[0.5em] text-text outline-none focus:border-accent"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-text-secondary">
              Повторите код-пароль
            </label>
            <input
              type="password"
              inputMode="numeric"
              pattern="\d{4}"
              maxLength={4}
              autoComplete="new-password"
              value={pinConfirm}
              onChange={(e) => setPinConfirm(e.target.value.replace(/\D/g, '').slice(0, 4))}
              placeholder="••••"
              className="mt-1 h-11 w-full rounded-xl border border-border bg-bg px-3.5 text-center text-lg font-bold tracking-[0.5em] text-text outline-none focus:border-accent"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-text-secondary">
              Текущий пароль от аккаунта
            </label>
            <input
              type="password"
              autoComplete="current-password"
              value={pinPassword}
              onChange={(e) => setPinPassword(e.target.value)}
              className="mt-1 h-11 w-full rounded-xl border border-border bg-bg px-3.5 text-base text-text outline-none focus:border-accent lg:text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={setPinMut.isPending}
            className="no-select h-11 w-full rounded-xl bg-accent text-sm font-semibold text-accent-fg hover:opacity-95 disabled:opacity-50"
          >
            {setPinMut.isPending ? 'Сохранение...' : 'Сохранить код-пароль'}
          </button>
        </form>
      </AdaptiveOverlay>

      {/* Remove PIN Overlay */}
      <AdaptiveOverlay
        open={removePinOpen}
        onOpenChange={setRemovePinOpen}
        title="Отключить код-пароль?"
        description="Введите пароль от аккаунта, чтобы удалить код-пароль"
      >
        <form onSubmit={(e) => void handleRemovePin(e)} className="space-y-3.5">
          {removePinError ? (
            <div className="rounded-xl bg-expense-soft px-3 py-2 text-xs font-medium text-expense">
              {removePinError}
            </div>
          ) : null}

          <div>
            <label className="block text-xs font-medium text-text-secondary">Текущий пароль</label>
            <input
              type="password"
              autoComplete="current-password"
              value={removePinPassword}
              onChange={(e) => setRemovePinPassword(e.target.value)}
              className="mt-1 h-11 w-full rounded-xl border border-border bg-bg px-3.5 text-base text-text outline-none focus:border-accent lg:text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={removePinMut.isPending}
            className="no-select h-11 w-full rounded-xl bg-expense text-sm font-semibold text-white hover:opacity-95 disabled:opacity-50"
          >
            {removePinMut.isPending ? 'Отключение...' : 'Отключить код-пароль'}
          </button>
        </form>
      </AdaptiveOverlay>

      {/* Rename Passkey Overlay */}
      <AdaptiveOverlay
        open={Boolean(renamingKey)}
        onOpenChange={(open) => {
          if (!open) setRenamingKey(null);
        }}
        title="Название устройства"
      >
        <form onSubmit={(e) => void handleRenameSubmit(e)} className="space-y-3.5">
          <input
            type="text"
            maxLength={60}
            value={renameDraft}
            onChange={(e) => setRenameDraft(e.target.value)}
            placeholder="Например: iPhone Тани"
            className="h-11 w-full rounded-xl border border-border bg-bg px-3.5 text-base text-text outline-none focus:border-accent lg:text-sm"
          />
          <button
            type="submit"
            disabled={renamePasskeyMut.isPending || !renameDraft.trim()}
            className="no-select h-11 w-full rounded-xl bg-accent text-sm font-semibold text-accent-fg disabled:opacity-50"
          >
            {renamePasskeyMut.isPending ? 'Сохранение...' : 'Сохранить'}
          </button>
        </form>
      </AdaptiveOverlay>

      {/* Delete Passkey Confirm */}
      <ConfirmDialog
        open={Boolean(deletingKey)}
        onOpenChange={(open) => {
          if (!open) setDeletingKey(null);
        }}
        title="Удалить ключ биометрии?"
        description={
          deletingKey
            ? `Устройство «${deletingKey.deviceName}» больше не сможет входить по этому ключу.`
            : ''
        }
        confirmLabel="Удалить ключ"
        danger
        pending={deletePasskeyMut.isPending}
        onConfirm={() => {
          if (!deletingKey) return;
          deletePasskeyMut.mutate(deletingKey.id, {
            onSuccess: () => {
              setDeletingKey(null);
              setNotice({ tone: 'ok', text: 'Ключ биометрии удалён' });
            },
          });
        }}
      />
    </section>
  );
}
