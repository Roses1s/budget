import { type PushCategory } from '@budget/shared';
import * as Switch from '@radix-ui/react-switch';
import { Bell, BellOff, BellRing, Send, Smartphone, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  useDeletePushSubscriptionMutation,
  usePushStateQuery,
  useRegisterPushSubscriptionMutation,
  useSendTestPushMutation,
  useUpdatePushPreferencesMutation,
} from '../hooks/usePush';
import { usePwaInstall } from '../hooks/usePwaInstall';
import { triggerHaptic } from '../lib/haptics';
import {
  getCurrentBrowserSubscription,
  getNotificationPermission,
  isIosDevice,
  isWebPushSupported,
  subscribeDeviceForPush,
  unsubscribeDeviceFromPush,
} from '../lib/push';

interface CategoryItem {
  key: PushCategory;
  label: string;
  description: string;
}

const PUSH_CATEGORIES: readonly CategoryItem[] = [
  {
    key: 'games',
    label: 'Игры',
    description: 'Ходы партнёра, новые партии и реванши',
  },
  {
    key: 'notesAndCoupons',
    label: 'Записки и купоны',
    description: 'Записки на холодильник и активация купонов',
  },
  {
    key: 'sharedTransactions',
    label: 'Общие операции',
    description: 'Новые траты, доходы и переводы по общим счетам',
  },
  {
    key: 'approvals',
    label: 'Согласования',
    description: 'Совпадения идей («Оба хотят!») и «Хочу купить»',
  },
  {
    key: 'shopping',
    label: 'Список покупок',
    description: 'Новые пункты в общем списке покупок',
  },
];

interface PushSettingsCardProps {
  embedded?: boolean;
}

export function PushSettingsCard({ embedded = false }: PushSettingsCardProps) {
  const { isStandalone } = usePwaInstall();
  const pushQuery = usePushStateQuery(true);
  const registerSub = useRegisterPushSubscriptionMutation();
  const deleteSub = useDeletePushSubscriptionMutation();
  const updatePrefs = useUpdatePushPreferencesMutation();
  const sendTest = useSendTestPushMutation();

  const [localEndpoint, setLocalEndpoint] = useState<string | null>(null);
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    getNotificationPermission(),
  );
  const [busy, setBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    tone: 'ok' | 'err';
    text: string;
  } | null>(null);

  const supported = isWebPushSupported();
  const iosNeedsHomeScreen = isIosDevice() && !isStandalone;

  useEffect(() => {
    if (!supported) return;
    let active = true;
    void getCurrentBrowserSubscription().then((sub) => {
      if (!active) return;
      setLocalEndpoint(sub?.endpoint ?? null);
      setPermission(getNotificationPermission());
    });
    return () => {
      active = false;
    };
  }, [supported, pushQuery.data?.subscriptions.length]);

  const data = pushQuery.data;
  const isThisDeviceRegistered = Boolean(
    localEndpoint && data?.subscriptions.some((s) => s.endpoint === localEndpoint),
  );
  const totalDevices = data?.subscriptions.length ?? 0;

  const handleEnable = async () => {
    if (!data?.vapidPublicKey) return;
    setBusy(true);
    setStatusMessage(null);
    try {
      // iOS Safari requires Notification.requestPermission() synchronously inside the click gesture
      const serialized = await subscribeDeviceForPush(data.vapidPublicKey);
      await registerSub.mutateAsync(serialized);
      setLocalEndpoint(serialized.endpoint);
      setPermission(getNotificationPermission());
      triggerHaptic(16);
      setStatusMessage({ tone: 'ok', text: 'Уведомления включены на этом устройстве' });
    } catch (err) {
      setPermission(getNotificationPermission());
      triggerHaptic(24);
      setStatusMessage({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Не удалось включить уведомления',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDisable = async () => {
    setBusy(true);
    setStatusMessage(null);
    try {
      const endpoint = await unsubscribeDeviceFromPush();
      const targetEndpoint = endpoint ?? localEndpoint;
      if (targetEndpoint) {
        await deleteSub.mutateAsync({ endpoint: targetEndpoint });
      }
      setLocalEndpoint(null);
      triggerHaptic(10);
      setStatusMessage({ tone: 'ok', text: 'Уведомления отключены на этом устройстве' });
    } catch (err) {
      setStatusMessage({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Не удалось отключить уведомления',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSendTest = async () => {
    setStatusMessage(null);
    try {
      const res = await sendTest.mutateAsync();
      if (res.sent > 0) {
        triggerHaptic(14);
        setStatusMessage({
          tone: 'ok',
          text:
            res.sent === 1
              ? 'Тестовый пуш отправлен! Проверьте шторку уведомлений.'
              : `Тестовый пуш отправлен на ${res.sent} устр.`,
        });
      } else {
        setStatusMessage({
          tone: 'err',
          text: 'Не удалось доставить тест — попробуйте переподключить устройство',
        });
      }
    } catch (err) {
      setStatusMessage({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Ошибка отправки теста',
      });
    }
  };

  const handleToggleCategory = (key: PushCategory, checked: boolean) => {
    if (checked) triggerHaptic(10);
    updatePrefs.mutate({ [key]: checked });
  };

  const content = (
    <>
      {!embedded ? (
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-surface-subtle text-text-secondary">
              {isThisDeviceRegistered ? (
                <BellRing className="h-4 w-4 text-accent" />
              ) : (
                <Bell className="h-4 w-4" />
              )}
            </div>
            <div>
              <h2 className="text-sm font-semibold text-text">Push-уведомления</h2>
              <p className="text-xs text-text-muted">События партнёра на экране блокировки</p>
            </div>
          </div>
          {data?.configured && (
            <span
              className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                isThisDeviceRegistered
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : 'bg-surface-subtle text-text-muted'
              }`}
            >
              {isThisDeviceRegistered
                ? 'Включены'
                : totalDevices > 0
                  ? `Другое устр. (${totalDevices})`
                  : 'Выключены'}
            </span>
          )}
        </div>
      ) : null}

      {pushQuery.isLoading ? (
        <div className="h-20 animate-pulse rounded-xl bg-surface-subtle" />
      ) : !data?.configured ? (
        <p className="text-xs text-text-muted">
          Push-уведомления пока не настроены на сервере (нужны VAPID-ключи в окружении).
        </p>
      ) : iosNeedsHomeScreen ? (
        <div className="rounded-xl border border-border bg-surface-subtle p-3 text-xs leading-relaxed text-text-muted">
          <p className="font-medium text-text">
            Для iPhone сначала добавьте приложение на экран «Домой»
          </p>
          <p className="mt-1">
            В Safari нажмите <span className="font-medium text-text">Поделиться</span> →{' '}
            <span className="font-medium text-text">На экран «Домой»</span>, затем откройте иконку
            «Бюджет» с домашнего экрана — и здесь появится кнопка включения пушей.
          </p>
        </div>
      ) : !supported ? (
        <p className="text-xs text-text-muted">
          Этот браузер не поддерживает Web Push уведомления. Откройте приложение в Chrome, Samsung
          Internet или Safari (iOS 16.4+).
        </p>
      ) : (
        <div className="space-y-4">
          {permission === 'denied' && (
            <div className="rounded-xl border border-danger/30 bg-danger/10 p-3 text-xs text-danger">
              Уведомления заблокированы в настройках браузера или телефона. Разрешите уведомления
              для <span className="font-medium">tanyavanya.ru</span> в системных настройках и
              обновите страницу.
            </div>
          )}

          {/* Device toggle + test push */}
          <div className="flex flex-wrap items-center gap-2">
            {isThisDeviceRegistered ? (
              <>
                <button
                  type="button"
                  onClick={() => void handleSendTest()}
                  disabled={sendTest.isPending || busy}
                  className="no-select inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-xl bg-accent px-3.5 py-2 text-xs font-semibold text-white transition active:scale-[0.99] disabled:opacity-60"
                >
                  <Send className="h-3.5 w-3.5" />
                  {sendTest.isPending ? 'Отправка…' : 'Тестовый пуш'}
                </button>
                <button
                  type="button"
                  onClick={() => void handleDisable()}
                  disabled={busy}
                  className="no-select inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-border bg-surface-subtle px-3 py-2 text-xs font-medium text-text-secondary transition hover:text-text disabled:opacity-60"
                >
                  <BellOff className="h-3.5 w-3.5" />
                  Отключить
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => void handleEnable()}
                disabled={busy || permission === 'denied'}
                className="no-select inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-white transition active:scale-[0.99] disabled:opacity-60"
              >
                <BellRing className="h-4 w-4" />
                {busy ? 'Подключение…' : 'Включить уведомления на этом устройстве'}
              </button>
            )}
          </div>

          {statusMessage && (
            <p
              className={`rounded-xl px-3 py-2 text-xs ${
                statusMessage.tone === 'ok'
                  ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                  : 'bg-danger/10 text-danger'
              }`}
            >
              {statusMessage.text}
            </p>
          )}

          {/* 5 category toggles */}
          <div className="space-y-1 border-t border-border pt-3">
            <p className="mb-2 text-[11px] font-medium uppercase tracking-wide text-text-muted">
              О чём уведомлять
            </p>
            {PUSH_CATEGORIES.map((item) => {
              const checked = data.preferences[item.key];
              return (
                <div
                  key={item.key}
                  className="flex items-center justify-between gap-3 rounded-xl py-2"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-text">{item.label}</p>
                    <p className="text-xs text-text-muted">{item.description}</p>
                  </div>
                  <Switch.Root
                    checked={checked}
                    onCheckedChange={(val) => handleToggleCategory(item.key, val)}
                    aria-label={item.label}
                    className="no-select relative h-7 w-12 shrink-0 cursor-pointer rounded-full border border-border bg-surface-subtle transition-colors data-[state=checked]:border-accent data-[state=checked]:bg-accent"
                  >
                    <Switch.Thumb className="block h-5 w-5 translate-x-1 rounded-full bg-white shadow transition-transform data-[state=checked]:translate-x-6" />
                  </Switch.Root>
                </div>
              );
            })}
            <p className="pt-1 text-[11px] text-text-muted">
              Личные счета и секретные брони подарков никогда не попадают в уведомления. Если
              приложение открыто прямо сейчас, лишние пуши не приходят.
            </p>
          </div>

          {/* Connected devices list */}
          {data.subscriptions.length > 0 && (
            <div className="space-y-1.5 border-t border-border pt-3">
              <p className="text-[11px] font-medium uppercase tracking-wide text-text-muted">
                Подключённые устройства ({data.subscriptions.length})
              </p>
              {data.subscriptions.map((sub) => {
                const isThisDevice = sub.endpoint === localEndpoint;
                return (
                  <div
                    key={sub.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-border bg-surface-subtle/60 px-3 py-2"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <Smartphone className="h-4 w-4 shrink-0 text-text-muted" />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium text-text">
                          {sub.deviceLabel}
                          {isThisDevice && (
                            <span className="ml-1.5 rounded bg-accent/15 px-1.5 py-0.5 text-[10px] text-accent">
                              это
                            </span>
                          )}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (isThisDevice) {
                          void handleDisable();
                        } else {
                          deleteSub.mutate({ id: sub.id });
                        }
                      }}
                      disabled={deleteSub.isPending || busy}
                      aria-label={`Удалить устройство ${sub.deviceLabel}`}
                      className="no-select inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-text-muted transition hover:bg-danger/10 hover:text-danger"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </>
  );

  if (embedded) {
    return <div>{content}</div>;
  }

  return <section className="rounded-card border border-border bg-surface p-4">{content}</section>;
}
