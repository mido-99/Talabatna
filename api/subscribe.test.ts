import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { setupTestDatabase, testSchema, type TestDatabase } from './_test-helpers';

const suite = describe.skipIf(!process.env.TEST_DATABASE_URL);
const setupKey = 'test-setup-key';
const publicKey = 'test-public-key';

interface MemberSession {
  readonly token: string;
  readonly member: { readonly id: string; readonly name: string };
}

function jsonRequest(method: string, body?: unknown, token?: string): Request {
  const headers = new Headers();
  if (body !== undefined) {
    headers.set('content-type', 'application/json');
  }
  if (token !== undefined) {
    headers.set('authorization', `Bearer ${token}`);
  }
  return new Request('http://localhost/api/subscribe', {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

const endpoint = 'https://push.example/device';
const keys = { p256dh: 'p256dh-key', auth: 'auth-key' };

suite('/api/subscribe', () => {
  let database!: TestDatabase;
  let create!: typeof import('./create').POST;
  let join!: typeof import('./join').POST;
  let getSubscribe!: typeof import('./subscribe').GET;
  let postSubscribe!: typeof import('./subscribe').POST;
  let deleteSubscribe!: typeof import('./subscribe').DELETE;

  async function setup(): Promise<{ first: MemberSession; second: MemberSession }> {
    const created = await create(
      new Request('http://localhost/api/create', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ setupKey }),
      }),
    );
    expect(created.status).toBe(201);
    const { link } = (await created.json()) as { link: string };

    const first = await joinMember(link, 'أحمد');
    const second = await joinMember(link, 'سارة');
    return { first, second };
  }

  async function joinMember(link: string, name: string): Promise<MemberSession> {
    const response = await join(
      new Request('http://localhost/api/join', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name, link }),
      }),
    );
    expect(response.status).toBe(201);
    return (await response.json()) as MemberSession;
  }

  async function subscriptionRow(
    endpointValue: string,
  ): Promise<{ member_id: string } | undefined> {
    const { rows } = await database.client.query<{ member_id: string }>(
      `select member_id from "${testSchema}".push_subscription where endpoint = $1`,
      [endpointValue],
    );
    return rows[0];
  }

  beforeAll(async () => {
    process.env.SETUP_KEY = setupKey;
    process.env.VAPID_PUBLIC_KEY = publicKey;
    database = await setupTestDatabase();
    ({ POST: create } = await import('./create'));
    ({ POST: join } = await import('./join'));
    ({
      GET: getSubscribe,
      POST: postSubscribe,
      DELETE: deleteSubscribe,
    } = await import('./subscribe'));
  }, 60_000);

  afterAll(async () => {
    await database.teardown();
  });

  beforeEach(async () => {
    await database.truncate();
    process.env.VAPID_PUBLIC_KEY = publicKey;
  });

  it('requires a Member on every method', async () => {
    expect((await getSubscribe(jsonRequest('GET'))).status).toBe(401);
    expect((await postSubscribe(jsonRequest('POST', { endpoint, keys }))).status).toBe(401);
    expect((await deleteSubscribe(jsonRequest('DELETE', { endpoint }))).status).toBe(401);
  });

  it('returns the VAPID public key or a 500 when it is not configured', async () => {
    const { first } = await setup();

    const response = await getSubscribe(jsonRequest('GET', undefined, first.token));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ publicKey });

    delete process.env.VAPID_PUBLIC_KEY;
    const missing = await getSubscribe(jsonRequest('GET', undefined, first.token));
    expect(missing.status).toBe(500);
    expect(await missing.json()).toEqual({ error: 'internal_error' });
  });

  it('upserts by endpoint and reassigns a device that moves to another Member', async () => {
    const { first, second } = await setup();

    const created = await postSubscribe(jsonRequest('POST', { endpoint, keys }, first.token));
    expect(created.status).toBe(201);
    expect((await subscriptionRow(endpoint))?.member_id).toBe(first.member.id);

    const reassigned = await postSubscribe(jsonRequest('POST', { endpoint, keys }, second.token));
    expect(reassigned.status).toBe(204);
    expect((await subscriptionRow(endpoint))?.member_id).toBe(second.member.id);

    const { rows } = await database.client.query<{ count: number }>(
      `select count(*)::int as count from "${testSchema}".push_subscription`,
    );
    expect(rows[0]?.count).toBe(1);
  });

  it('accepts the flat key shape as well', async () => {
    const { first } = await setup();
    const flatEndpoint = 'https://push.example/flat';

    const response = await postSubscribe(
      jsonRequest('POST', { endpoint: flatEndpoint, ...keys }, first.token),
    );

    expect(response.status).toBe(201);
    expect((await subscriptionRow(flatEndpoint))?.member_id).toBe(first.member.id);
  });

  it('delete removes only the member subscription and is idempotent', async () => {
    const { first, second } = await setup();
    await postSubscribe(jsonRequest('POST', { endpoint, keys }, first.token));

    const byOther = await deleteSubscribe(jsonRequest('DELETE', { endpoint }, second.token));
    expect(byOther.status).toBe(204);
    expect((await subscriptionRow(endpoint))?.member_id).toBe(first.member.id);

    const byOwner = await deleteSubscribe(jsonRequest('DELETE', { endpoint }, first.token));
    expect(byOwner.status).toBe(204);
    expect(await subscriptionRow(endpoint)).toBeUndefined();

    const absent = await deleteSubscribe(jsonRequest('DELETE', { endpoint }, first.token));
    expect(absent.status).toBe(204);
  });

  it('rejects invalid subscriptions', async () => {
    const { first } = await setup();

    for (const body of [
      { endpoint: 'http://push.example/device', keys },
      { endpoint: 'not a url', keys },
      { endpoint, keys: { p256dh: '', auth: 'auth-key' } },
      { endpoint, keys: { p256dh: 'p256dh-key' } },
      { keys },
    ]) {
      const response = await postSubscribe(jsonRequest('POST', body, first.token));
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: 'invalid_body' });
    }
  });
});
