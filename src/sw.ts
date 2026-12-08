/// <reference lib="webworker" />
import { clientsClaim } from 'workbox-core';
import {
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  precacheAndRoute,
} from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';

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

// Ticket 11 fills these two in; they are inert now so the worker is already
// push-ready when the subscription code lands.
self.addEventListener('push', () => {
  // Ticket 11 shows the notification for a submitted push payload.
});

self.addEventListener('notificationclick', () => {
  // Ticket 11 focuses the app when a notification is tapped.
});
