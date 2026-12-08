/// <reference lib="webworker" />
import { clientsClaim } from 'workbox-core';
import {
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  precacheAndRoute,
} from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { handleNotificationClick, handlePush } from './swNotifications';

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
  handlePush(event, self.registration);
});

self.addEventListener('notificationclick', (event) => {
  handleNotificationClick(event, self.clients);
});
