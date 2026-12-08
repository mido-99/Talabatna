import { requestTimeout } from './api';
import { readSession } from './db';

export interface PushSubscriptionPayload {
  readonly endpoint: string;
  readonly keys: {
    readonly p256dh: string;
    readonly auth: string;
  };
}

/**
 * The browser boundary. Tests inject a fake here; production wires it to
 * Notification, the service worker registration and fetch.
 */
export interface PushBoundary {
  readonly supported: boolean;
  readonly permission: () => NotificationPermission;
  readonly requestPermission: () => Promise<NotificationPermission>;
  readonly existingSubscription: () => Promise<PushSubscriptionPayload | null>;
  readonly subscribe: (publicKey: string) => Promise<PushSubscriptionPayload>;
  readonly unsubscribe: () => Promise<void>;
  readonly fetch: typeof fetch;
  readonly readToken: () => Promise<string | null>;
  readonly storage: Pick<Storage, 'getItem' | 'setItem'>;
}

export type PushStatus = 'unsupported' | 'blocked' | 'off' | 'on';

export interface PushController {
  status: () => Promise<PushStatus>;
  ensureSubscription: () => Promise<void>;
  enable: () => Promise<void>;
  disable: () => Promise<void>;
  requestPermissionOnce: () => Promise<void>;
}

const askedKey = 'talabatna-push-asked';

export function createPush(boundary: PushBoundary): PushController {
  let permissionInFlight: Promise<void> | null = null;

  async function ensureSubscription(): Promise<void> {
    if (!boundary.supported || boundary.permission() !== 'granted') {
      return;
    }

    const token = await boundary.readToken();
    if (token === null) {
      return;
    }

    const existing = await boundary.existingSubscription();
    const subscription = existing ?? (await subscribeNew(token));
    if (subscription !== null) {
      await postSubscription(token, subscription);
    }
  }

  async function subscribeNew(token: string): Promise<PushSubscriptionPayload | null> {
    const key = await loadPublicKey(token);
    return key === null ? null : boundary.subscribe(key);
  }

  async function loadPublicKey(token: string): Promise<string | null> {
    const response = await boundary.fetch('/api/subscribe', {
      headers: authorizationHeader(token),
      signal: AbortSignal.timeout(requestTimeout),
    });
    if (!response.ok) {
      return null;
    }

    const body: unknown = await response.json();
    if (!isRecord(body) || typeof body.publicKey !== 'string' || body.publicKey === '') {
      return null;
    }
    return body.publicKey;
  }

  async function postSubscription(
    token: string,
    subscription: PushSubscriptionPayload,
  ): Promise<void> {
    await boundary.fetch('/api/subscribe', {
      method: 'POST',
      headers: { ...authorizationHeader(token), 'content-type': 'application/json' },
      body: JSON.stringify(subscription),
      signal: AbortSignal.timeout(requestTimeout),
    });
  }

  async function deleteSubscription(token: string, endpoint: string): Promise<void> {
    await boundary.fetch('/api/subscribe', {
      method: 'DELETE',
      headers: { ...authorizationHeader(token), 'content-type': 'application/json' },
      body: JSON.stringify({ endpoint }),
      signal: AbortSignal.timeout(requestTimeout),
    });
  }

  /** What the per-phone switch shows: stored permission plus this browser's subscription. */
  async function status(): Promise<PushStatus> {
    if (!boundary.supported) {
      return 'unsupported';
    }
    if (boundary.permission() === 'denied') {
      return 'blocked';
    }
    if (boundary.permission() !== 'granted') {
      return 'off';
    }
    return (await boundary.existingSubscription()) === null ? 'off' : 'on';
  }

  async function enable(): Promise<void> {
    if (!boundary.supported) {
      return;
    }
    if (boundary.permission() !== 'granted') {
      const permission = await boundary.requestPermission();
      if (permission !== 'granted') {
        return;
      }
    }
    await ensureSubscription();
  }

  async function disable(): Promise<void> {
    const existing = await boundary.existingSubscription();
    if (existing === null) {
      return;
    }

    await boundary.unsubscribe();
    const token = await boundary.readToken();
    if (token !== null) {
      await deleteSubscription(token, existing.endpoint);
    }
  }

  async function requestPermissionOnce(): Promise<void> {
    if (!boundary.supported) {
      return;
    }
    if (permissionInFlight !== null) {
      return permissionInFlight;
    }
    if (wasAsked(boundary.storage)) {
      return;
    }

    // Mark before prompting so a double tap cannot ask twice, and so a denied
    // or failed prompt is never repeated on a later add.
    rememberAsked(boundary.storage);
    permissionInFlight = (async () => {
      if (boundary.permission() === 'denied') {
        return;
      }
      if (boundary.permission() !== 'granted') {
        const permission = await boundary.requestPermission();
        if (permission !== 'granted') {
          return;
        }
      }
      await ensureSubscription();
    })().finally(() => {
      permissionInFlight = null;
    });

    return permissionInFlight;
  }

  // Push is optional: a failed subscription must never block adding to the
  // Cart or surface an error on the Add page.
  function bestEffort(action: () => Promise<void>): Promise<void> {
    return action().catch(() => undefined);
  }

  return {
    status: () => status().catch(() => 'off' as const),
    ensureSubscription: () => bestEffort(ensureSubscription),
    enable: () => bestEffort(enable),
    disable: () => bestEffort(disable),
    requestPermissionOnce: () => bestEffort(requestPermissionOnce),
  };
}

function wasAsked(storage: PushBoundary['storage']): boolean {
  try {
    return storage.getItem(askedKey) === '1';
  } catch {
    return false;
  }
}

function rememberAsked(storage: PushBoundary['storage']): void {
  try {
    storage.setItem(askedKey, '1');
  } catch {
    // Blocked storage costs only a repeated best-effort attempt.
  }
}

function authorizationHeader(token: string): Record<string, string> {
  return { authorization: `Bearer ${token}` };
}

function isRecord(raw: unknown): raw is Record<string, unknown> {
  return raw !== null && typeof raw === 'object' && !Array.isArray(raw);
}

let defaultController: PushController | undefined;

function browserPush(): PushController {
  defaultController ??= createPush(browserBoundary());
  return defaultController;
}

/** Requests permission once after the first successful add. */
export function requestPushPermissionOnce(): Promise<void> {
  return browserPush().requestPermissionOnce();
}

/** Subscribes this phone and registers it with the Family. */
export function enablePush(): Promise<void> {
  return browserPush().enable();
}

/** Unsubscribes this phone and deletes its server subscription. */
export function disablePush(): Promise<void> {
  return browserPush().disable();
}

/** The state the Settings switch shows for this phone. */
export function pushStatus(): Promise<PushStatus> {
  return browserPush().status();
}

/** Re-registers an existing browser subscription when the server forgot it. */
export function ensurePushSubscription(): Promise<void> {
  return browserPush().ensureSubscription();
}

function browserBoundary(): PushBoundary {
  return {
    get supported(): boolean {
      return supportsPush();
    },
    permission: () => (typeof Notification === 'undefined' ? 'denied' : Notification.permission),
    requestPermission: () => Notification.requestPermission(),
    existingSubscription: async () => {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      return subscription === null ? null : toSubscriptionPayload(subscription);
    },
    subscribe: async (publicKey) => {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });
      const payload = toSubscriptionPayload(subscription);
      if (payload === null) {
        throw new Error('push subscription is missing its keys');
      }
      return payload;
    },
    unsubscribe: async () => {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      if (subscription !== null) {
        await subscription.unsubscribe();
      }
    },
    fetch: (input, init) => globalThis.fetch(input, init),
    readToken: async () => (await readSession())?.token ?? null,
    storage: window.localStorage,
  };
}

function supportsPush(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    typeof Notification !== 'undefined'
  );
}

function toSubscriptionPayload(subscription: PushSubscription): PushSubscriptionPayload | null {
  const json = subscription.toJSON();
  const p256dh = json.keys?.p256dh;
  const auth = json.keys?.auth;
  if (
    typeof json.endpoint !== 'string' ||
    json.endpoint === '' ||
    typeof p256dh !== 'string' ||
    typeof auth !== 'string'
  ) {
    return null;
  }
  return { endpoint: json.endpoint, keys: { p256dh, auth } };
}

function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const normalized = (base64 + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(normalized);
  const bytes = new Uint8Array(raw.length);
  for (let index = 0; index < raw.length; index += 1) {
    bytes[index] = raw.charCodeAt(index);
  }
  return bytes;
}
