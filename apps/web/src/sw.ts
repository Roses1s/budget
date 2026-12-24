import { clientsClaim } from 'workbox-core';
import {
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  precacheAndRoute,
  type PrecacheEntry,
} from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';

declare const self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: Array<PrecacheEntry | string>;
};

clientsClaim();

self.addEventListener('message', (event: ExtendableMessageEvent) => {
  if (
    event.data &&
    typeof event.data === 'object' &&
    (event.data as { type?: unknown }).type === 'SKIP_WAITING'
  ) {
    void self.skipWaiting();
  }
});

cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);

// SPA Navigation fallback — matches previous generateSW behavior (never intercepts /api/*)
registerRoute(
  new NavigationRoute(createHandlerBoundToURL('/index.html'), {
    denylist: [/^\/api/, /^\/robots\.txt$/],
  }),
);

interface IncomingPushPayload {
  title?: unknown;
  body?: unknown;
  url?: unknown;
  tag?: unknown;
}

function sanitizeRelativeUrl(raw: unknown): string {
  if (typeof raw === 'string' && raw.startsWith('/') && !raw.startsWith('//')) {
    return raw;
  }
  return '/';
}

self.addEventListener('push', (event: PushEvent) => {
  let title = 'Бюджет';
  let body = 'Новое уведомление';
  let url = '/';
  let tag: string | undefined;

  try {
    const parsed = event.data?.json() as IncomingPushPayload | undefined;
    if (parsed && typeof parsed === 'object') {
      if (typeof parsed.title === 'string' && parsed.title.trim()) {
        title = parsed.title.trim();
      }
      if (typeof parsed.body === 'string' && parsed.body.trim()) {
        body = parsed.body.trim();
      }
      url = sanitizeRelativeUrl(parsed.url);
      if (typeof parsed.tag === 'string' && parsed.tag.trim()) {
        tag = parsed.tag.trim();
      }
    }
  } catch {
    const text = event.data?.text();
    if (text && text.trim()) {
      body = text.trim();
    }
  }

  // Always show a visible notification on every push event (required by Apple APNs for iOS Web Push)
  const options: NotificationOptions & { renotify?: boolean } = {
    body,
    icon: '/icons/icon-192.png',
    badge: '/icons/badge-96.png',
    tag,
    ...(tag ? { renotify: true } : {}),
    data: { url },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event: NotificationEvent) => {
  event.notification.close();

  const rawUrl = (event.notification.data as { url?: unknown } | null)?.url;
  const targetPath = sanitizeRelativeUrl(rawUrl);
  const fullTargetUrl = new URL(targetPath, self.location.origin).href;

  event.waitUntil(
    (async () => {
      const windowClients = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });

      const sameOriginClients = windowClients.filter((client) =>
        client.url.startsWith(self.location.origin),
      );

      if (sameOriginClients.length > 0) {
        const preferred =
          sameOriginClients.find((client) => client.focused) ?? sameOriginClients[0]!;
        preferred.postMessage({ type: 'PUSH_NAVIGATE', url: targetPath });
        if ('focus' in preferred) {
          await preferred.focus();
        }
        return;
      }

      if (self.clients.openWindow) {
        await self.clients.openWindow(fullTargetUrl);
      }
    })(),
  );
});

self.addEventListener('pushsubscriptionchange', (event: Event) => {
  const extendable = event as ExtendableEvent;
  extendable.waitUntil(
    (async () => {
      const windowClients = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });
      for (const client of windowClients) {
        client.postMessage({ type: 'PUSH_SUBSCRIPTION_CHANGED' });
      }
    })(),
  );
});
