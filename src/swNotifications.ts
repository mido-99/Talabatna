import { parsePushNotification, type PushNotification } from '../shared/notifications';

/** The slice of a push event the handler reads, so a test can pass a fake. */
export interface PushEventLike {
  readonly data: { json(): unknown } | null;
  waitUntil(work: Promise<unknown>): void;
}

/** The slice of a notificationclick event the handler reads. */
export interface NotificationClickEventLike {
  readonly notification: {
    close(): void;
    readonly data?: unknown;
  };
  waitUntil(work: Promise<unknown>): void;
}

/** What the push handler needs from the service worker global. */
export interface NotificationRegistration {
  showNotification(title: string, options: NotificationOptions): Promise<void>;
}

/** What the click handler needs from the service worker global. */
export interface NotificationClients {
  matchAll(options: {
    type: 'window';
    includeUncontrolled: boolean;
  }): Promise<readonly NotificationClient[]>;
  openWindow(url: string): Promise<unknown>;
}

interface NotificationClient {
  navigate?(url: string): Promise<unknown>;
  focus?(): Promise<unknown>;
}

interface FocusableClient extends NotificationClient {
  navigate(url: string): Promise<unknown>;
  focus(): Promise<unknown>;
}

/** Shows one notification for a parsed push payload and ignores a bad payload. */
export function handlePush(event: PushEventLike, registration: NotificationRegistration): void {
  const notification = readPushNotification(event.data);
  if (notification === null) {
    return;
  }

  event.waitUntil(
    registration.showNotification(notification.title, {
      body: notification.body,
      lang: 'ar',
      dir: 'rtl',
      data: { url: notification.url },
    }),
  );
}

/** Closes the tapped notification, then opens or focuses a client on its url. */
export function handleNotificationClick(
  event: NotificationClickEventLike,
  clients: NotificationClients,
): void {
  event.notification.close();
  event.waitUntil(openOrFocus(clients, notificationUrl(event.notification.data)));
}

function readPushNotification(data: PushEventLike['data']): PushNotification | null {
  if (data === null) {
    return null;
  }

  try {
    return parsePushNotification(data.json());
  } catch {
    return null;
  }
}

function notificationUrl(data: unknown): string {
  if (data !== null && typeof data === 'object' && 'url' in data) {
    const url = (data as { readonly url?: unknown }).url;
    if (typeof url === 'string' && url.startsWith('/') && !url.startsWith('//')) {
      return url;
    }
  }
  return '/';
}

async function openOrFocus(clients: NotificationClients, target: string): Promise<void> {
  const windows = await clients.matchAll({ type: 'window', includeUncontrolled: true });
  for (const client of windows) {
    if (!isWindowClient(client)) {
      continue;
    }
    await client.navigate(target).catch(() => null);
    await client.focus();
    return;
  }
  await clients.openWindow(target);
}

function isWindowClient(client: NotificationClient): client is FocusableClient {
  return client.navigate !== undefined && client.focus !== undefined;
}
