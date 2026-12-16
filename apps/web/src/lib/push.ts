export interface SerializedPushSubscription {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
}

export function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function isIosDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return (
    /iPhone|iPad|iPod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

export function isWebPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export function getNotificationPermission(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

async function getReadyServiceWorker(timeoutMs = 5_000): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }
  const existing = await navigator.serviceWorker.getRegistration();
  if (existing?.active) {
    return existing;
  }

  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    const reg = await Promise.race<ServiceWorkerRegistration | null>([
      navigator.serviceWorker.ready,
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), timeoutMs);
      }),
    ]);
    return reg;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function extractSubscriptionKeys(sub: PushSubscription): SerializedPushSubscription | null {
  const json = sub.toJSON();
  const p256dh = json.keys?.p256dh;
  const auth = json.keys?.auth;
  if (!sub.endpoint || !p256dh || !auth) return null;
  return {
    endpoint: sub.endpoint,
    keys: { p256dh, auth },
  };
}

export async function getCurrentBrowserSubscription(): Promise<PushSubscription | null> {
  if (!isWebPushSupported()) return null;
  const reg = await getReadyServiceWorker(4_000);
  if (!reg?.pushManager) return null;
  try {
    return await reg.pushManager.getSubscription();
  } catch {
    return null;
  }
}

/**
 * Requests notification permission FIRST (required inside the click user-gesture on iOS Safari)
 * and subscribes the device via PushManager using the server's VAPID public key.
 */
export async function subscribeDeviceForPush(
  vapidPublicKey: string,
): Promise<SerializedPushSubscription> {
  if (!isWebPushSupported()) {
    throw new Error('Этот браузер не поддерживает Web Push уведомления');
  }

  // Must run immediately in the click handler before any network awaits (iOS Safari requirement)
  const permission =
    Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();

  if (permission !== 'granted') {
    throw new Error(
      permission === 'denied'
        ? 'Уведомления заблокированы в настройках браузера или телефона'
        : 'Вы не разрешили показ уведомлений',
    );
  }

  const reg = await getReadyServiceWorker(8_000);
  if (!reg?.pushManager) {
    throw new Error('Service Worker ещё не готов. Обновите страницу и попробуйте снова.');
  }

  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
    });
  }

  const serialized = extractSubscriptionKeys(sub);
  if (!serialized) {
    throw new Error('Браузер вернул неполные ключи push-подписки');
  }
  return serialized;
}

export async function unsubscribeDeviceFromPush(): Promise<string | null> {
  const sub = await getCurrentBrowserSubscription();
  if (!sub) return null;
  const endpoint = sub.endpoint;
  await sub.unsubscribe();
  return endpoint;
}
