import { describe, expect, it } from 'vitest';
import { createPush, type PushBoundary, type PushSubscriptionPayload } from './push';

const deviceCredential = 'device-token';
const subscription: PushSubscriptionPayload = {
  endpoint: 'https://push.example/device',
  keys: { p256dh: 'p256dh-key', auth: 'auth-key' },
};

interface RequestRecord {
  readonly url: string;
  readonly init?: RequestInit;
}

interface FakeOptions {
  readonly supported?: boolean;
  readonly permission?: NotificationPermission;
  readonly grantedPermission?: NotificationPermission;
  readonly existing?: PushSubscriptionPayload | null;
  readonly deviceCredential?: string | null;
  readonly respond?: (request: RequestRecord) => Response;
}

function createFake(options: FakeOptions = {}) {
  let permission: NotificationPermission = options.permission ?? 'default';
  let permissionRequests = 0;
  let subscribeCalls = 0;
  let unsubscribeCalls = 0;
  let subscribedKey: string | null = null;
  const requests: RequestRecord[] = [];
  const stored = new Map<string, string>();

  const boundary: PushBoundary = {
    get supported(): boolean {
      return options.supported ?? true;
    },
    permission: () => permission,
    requestPermission: async () => {
      permissionRequests += 1;
      permission = options.grantedPermission ?? 'granted';
      return permission;
    },
    existingSubscription: async () => options.existing ?? null,
    subscribe: async (publicKey) => {
      subscribeCalls += 1;
      subscribedKey = publicKey;
      return subscription;
    },
    unsubscribe: async () => {
      unsubscribeCalls += 1;
    },
    fetch: (async (input, init) => {
      const request = { url: String(input), init };
      requests.push(request);
      if (options.respond !== undefined) {
        return options.respond(request);
      }
      if ((init?.method ?? 'GET') === 'GET') {
        return Response.json({ publicKey: 'test-public-key' });
      }
      return new Response(null, { status: 204 });
    }) as typeof fetch,
    readToken: async () =>
      options.deviceCredential === undefined ? deviceCredential : options.deviceCredential,
    storage: {
      getItem: (key) => stored.get(key) ?? null,
      setItem: (key, value) => {
        stored.set(key, value);
      },
    },
  };

  return {
    boundary,
    requests,
    stored,
    counts: () => ({ permissionRequests, subscribeCalls, unsubscribeCalls }),
    subscribedKey: () => subscribedKey,
  };
}

function postRequests(requests: readonly RequestRecord[]): RequestRecord[] {
  return requests.filter((request) => request.init?.method === 'POST');
}

describe('push permission', () => {
  it('asks once after the first add and registers the subscription', async () => {
    const fake = createFake();
    const push = createPush(fake.boundary);

    await push.requestPermissionOnce();
    await push.requestPermissionOnce();
    // A fresh launch reads the persisted flag and does not ask again.
    await createPush(fake.boundary).requestPermissionOnce();

    expect(fake.stored.get('talabatna-push-asked')).toBe('1');
    expect(fake.counts()).toEqual({
      permissionRequests: 1,
      subscribeCalls: 1,
      unsubscribeCalls: 0,
    });
    expect(fake.subscribedKey()).toBe('test-public-key');

    const posts = postRequests(fake.requests);
    expect(posts).toHaveLength(1);
    const headers = new Headers(posts[0]?.init?.headers);
    expect(headers.get('authorization')).toBe(`Bearer ${deviceCredential}`);
    expect(JSON.parse(String(posts[0]?.init?.body))).toEqual(subscription);
  });

  it('does nothing when permission is denied', async () => {
    const fake = createFake({ grantedPermission: 'denied' });
    const push = createPush(fake.boundary);

    await push.requestPermissionOnce();

    expect(fake.counts()).toEqual({
      permissionRequests: 1,
      subscribeCalls: 0,
      unsubscribeCalls: 0,
    });
    expect(fake.requests).toHaveLength(0);
  });

  it('does nothing when the browser lacks push support', async () => {
    const fake = createFake({ supported: false });
    const push = createPush(fake.boundary);

    await push.requestPermissionOnce();
    await push.enable();

    expect(fake.counts()).toEqual({
      permissionRequests: 0,
      subscribeCalls: 0,
      unsubscribeCalls: 0,
    });
    expect(fake.requests).toHaveLength(0);
  });

  it('registers without prompting when permission is already granted', async () => {
    const fake = createFake({ permission: 'granted' });
    const push = createPush(fake.boundary);

    await push.requestPermissionOnce();

    expect(fake.counts().permissionRequests).toBe(0);
    expect(fake.counts().subscribeCalls).toBe(1);
  });
});

describe('push enable and disable', () => {
  it('enable asks for permission and registers', async () => {
    const fake = createFake();
    const push = createPush(fake.boundary);

    await push.enable();

    expect(fake.counts().permissionRequests).toBe(1);
    expect(fake.counts().subscribeCalls).toBe(1);
    expect(postRequests(fake.requests)).toHaveLength(1);
  });

  it('disable unsubscribes and deletes the server subscription', async () => {
    const fake = createFake({ existing: subscription });
    const push = createPush(fake.boundary);

    await push.disable();

    expect(fake.counts().unsubscribeCalls).toBe(1);
    const deletes = fake.requests.filter((request) => request.init?.method === 'DELETE');
    expect(deletes).toHaveLength(1);
    const headers = new Headers(deletes[0]?.init?.headers);
    expect(headers.get('authorization')).toBe(`Bearer ${deviceCredential}`);
    expect(JSON.parse(String(deletes[0]?.init?.body))).toEqual({ endpoint: subscription.endpoint });
  });

  it('never rejects when the network fails', async () => {
    const fake = createFake({
      existing: subscription,
      respond: () => {
        throw new Error('network down');
      },
    });
    const push = createPush(fake.boundary);

    await expect(push.enable()).resolves.toBeUndefined();
    await expect(push.disable()).resolves.toBeUndefined();
  });
});

describe('push status for the settings switch', () => {
  it('maps permission and subscription to a switch state', async () => {
    expect(await createPush(createFake({ supported: false }).boundary).status()).toBe(
      'unsupported',
    );
    expect(await createPush(createFake({ permission: 'denied' }).boundary).status()).toBe(
      'blocked',
    );
    expect(await createPush(createFake({ permission: 'default' }).boundary).status()).toBe('off');
    expect(await createPush(createFake({ permission: 'granted' }).boundary).status()).toBe('off');
    expect(
      await createPush(
        createFake({ permission: 'granted', existing: subscription }).boundary,
      ).status(),
    ).toBe('on');
  });

  it('turns on after enable and off after disable', async () => {
    const fake = createFake({ permission: 'default', existing: subscription });
    const push = createPush(fake.boundary);
    await push.enable();
    expect(fake.requests.some((request) => request.init?.method === 'POST')).toBe(true);
    await push.disable();
    expect(fake.requests.some((request) => request.init?.method === 'DELETE')).toBe(true);
  });
});
