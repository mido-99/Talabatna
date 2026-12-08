/// <reference lib="webworker" />
import { clientsClaim } from 'workbox-core';
import {
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  precacheAndRoute,
} from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { parsePushNotification, type PushNotification } from '../shared/notifications';

declare let self: ServiceWorkerGlobalScope;

// The page owns activation timing: it messages SKIP_WAITING when the Member
// accepts the update. Claiming clients on activation makes that reload flow
// take effect, and it also lets a fresh install go offline right away.
clientsClaim();

precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();

// Every page path falls back to the precached shell, so the Cart opens offline.
// API calls are never navigations and never cached or intercepted.
registerRoute(
  new NavigationRoute(createHandlerBoundToURL('/index.html'), {
    denylist: [/^\/api\//],
  }),
);

self.addEventListener('message', (event) => {
  const message = event.data as { readonly type?: string } | null;
  if (message?.type === 'SKIP_WAITING') {
    void self.skipWaiting();
  }
});

self.addEventListener('push', (event) => {
  const notification = readPushNotification(event);
  if (notification === null) {
    return;
  }

  event.waitUntil(
    self.registration.showNotification(notification.title, {
      body: notification.body,
      lang: 'ar',
      dir: 'rtl',
      data: { url: notification.url },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(openOrFocus(notificationUrl(event.notification)));
});

function readPushNotification(event: PushEvent): PushNotification | null {
  if (event.data === null) {
    return null;
  }

  try {
    const raw: unknown = event.data.json();
    return parsePushNotification(raw);
  } catch {
    return null;
  }
}

function notificationUrl(notification: Notification): string {
  const data: unknown = notification.data;
  if (data !== null && typeof data === 'object' && 'url' in data) {
    const url = (data as { readonly url?: unknown }).url;
    if (typeof url === 'string' && url.startsWith('/') && !url.startsWith('//')) {
      return url;
    }
  }
  return '/';
}

async function openOrFocus(target: string): Promise<void> {
  const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  for (const client of clients) {
    if (!isWindowClient(client)) {
      continue;
    }
    await client.navigate(target).catch(() => null);
    await client.focus();
    return;
  }
  await self.clients.openWindow(target);
}

function isWindowClient(client: Client): client is WindowClient {
  return 'navigate' in client && 'focus' in client;
}
