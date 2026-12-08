import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { AddOp, FinishTripOp, SetStateOp } from '../shared/ops';
import type { PushSender } from './_push';
import { setupTestDatabase, testSchema, type TestDatabase } from './_test-helpers';

const suite = describe.skipIf(!process.env.TEST_DATABASE_URL);
const setupKey = 'test-setup-key';
const flushSecret = 'test-flush-secret';

interface MemberSession {
  readonly token: string;
  readonly member: { readonly id: string; readonly name: string };
}

interface SyncResponse {
  readonly ops: readonly { readonly op_id: string; readonly status: string }[];
}

interface Delivery {
  readonly endpoint: string;
  readonly payload: string;
}

function createSender(statusFor: (endpoint: string) => number = () => 200) {
  const deliveries: Delivery[] = [];
  const sender: PushSender = async (subscription, payload) => {
    deliveries.push({ endpoint: subscription.endpoint, payload });
    return { status: statusFor(subscription.endpoint) };
  };
  return { sender, deliveries };
}

function notificationBody(payload: string): string {
  const parsed = JSON.parse(payload) as { readonly body: string };
  return parsed.body;
}

function flushRequest(method = 'POST', secret: string | null = flushSecret): Request {
  const headers = new Headers();
  if (secret !== null) {
    headers.set('x-flush-secret', secret);
  }
  return new Request('http://localhost/api/flush', { method, headers });
}

suite('/api/flush', () => {
  let database!: TestDatabase;
  let create!: typeof import('./create').POST;
  let join!: typeof import('./join').POST;
  let syncRequest!: typeof import('./sync').POST;
  let createFlushHandler!: typeof import('./flush').createFlushHandler;
  let opCounter = 0;

  function nextOpId(kind: string): string {
    opCounter += 1;
    return `${kind}-${opCounter}`;
  }

  function addOp(member: MemberSession, item: string, deltaSteps = 4): AddOp {
    return {
      v: 2,
      op_id: nextOpId('add'),
      actor: member.member.id,
      type: 'add',
      item,
      unit: 'kilo',
      deltaSteps,
    };
  }

  function stateOp(member: MemberSession, item: string, state: string): SetStateOp {
    return {
      v: 2,
      op_id: nextOpId('state'),
      actor: member.member.id,
      type: 'set_state',
      item,
      state: state as SetStateOp['state'],
    };
  }

  function finishOp(member: MemberSession): FinishTripOp {
    return { v: 2, op_id: nextOpId('finish'), actor: member.member.id, type: 'finish_trip' };
  }

  async function createFamily(): Promise<string> {
    const response = await create(
      new Request('http://localhost/api/create', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ setupKey }),
      }),
    );
    expect(response.status).toBe(201);
    return ((await response.json()) as { link: string }).link;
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

  async function setup(names: readonly string[]): Promise<MemberSession[]> {
    const link = await createFamily();
    const sessions: MemberSession[] = [];
    for (const name of names) {
      sessions.push(await joinMember(link, name));
    }
    await seedCatalog();
    return sessions;
  }

  async function seedCatalog(): Promise<void> {
    const { rows } = await database.client.query<{ id: string }>(
      `insert into "${testSchema}".category (slug, name, color) values ('veg', 'خضار', '#1f7a4d') returning id`,
    );
    for (const [slug, name, emoji] of [
      ['tomato', 'طماطم', '🍅'],
      ['cucumber', 'خيار', '🥒'],
      ['onion', 'بصل', '🧅'],
      ['garlic', 'توم', '🧄'],
    ]) {
      await database.client.query(
        `insert into "${testSchema}".catalog_item (slug, name, emoji, category_id, default_unit)
         values ($1, $2, $3, $4, 'kilo')`,
        [slug, name, emoji, rows[0]?.id],
      );
    }
  }

  async function syncBody(token: string, ops: unknown[]): Promise<SyncResponse> {
    const response = await syncRequest(
      new Request('http://localhost/api/sync', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        body: JSON.stringify({ v: 2, ops }),
      }),
    );
    expect(response.status).toBe(200);
    return (await response.json()) as SyncResponse;
  }

  async function addSubscription(memberId: string, endpoint: string): Promise<void> {
    await database.client.query(
      `insert into "${testSchema}".push_subscription (member_id, endpoint, p256dh, auth)
       values ($1, $2, 'p256dh-key', 'auth-key')`,
      [memberId, endpoint],
    );
  }

  async function makeBatchesDue(): Promise<void> {
    await database.client.query(
      `update "${testSchema}".push_batch
       set due_at = now() - interval '1 second'
       where sent_at is null`,
    );
  }

  interface BatchRow {
    readonly payload: unknown;
    readonly claimed_at: string | null;
    readonly sent_at: string | null;
    readonly fail_count: number;
  }

  async function addBatches(): Promise<BatchRow[]> {
    const { rows } = await database.client.query<BatchRow>(
      `select payload, claimed_at, sent_at, fail_count
       from "${testSchema}".push_batch
       where kind = 'add'
       order by created_at, id`,
    );
    return rows;
  }

  beforeAll(async () => {
    process.env.SETUP_KEY = setupKey;
    process.env.FLUSH_SECRET = flushSecret;
    database = await setupTestDatabase();
    ({ POST: create } = await import('./create'));
    ({ POST: join } = await import('./join'));
    ({ POST: syncRequest } = await import('./sync'));
    ({ createFlushHandler } = await import('./flush'));
  }, 60_000);

  afterAll(async () => {
    await database.teardown();
  });

  beforeEach(async () => {
    await database.truncate();
    process.env.FLUSH_SECRET = flushSecret;
  });

  it('unauthorized flush is 401', async () => {
    const fake = createSender();
    const flush = createFlushHandler(fake.sender);

    const missing = await flush(flushRequest('POST', null));
    expect(missing.status).toBe(401);
    expect(await missing.json()).toEqual({ error: 'unauthorized' });

    const wrong = await flush(flushRequest('POST', 'wrong-secret'));
    expect(wrong.status).toBe(401);

    const saved = process.env.FLUSH_SECRET;
    delete process.env.FLUSH_SECRET;
    try {
      expect((await flush(flushRequest())).status).toBe(401);
    } finally {
      process.env.FLUSH_SECRET = saved;
    }

    expect(fake.deliveries).toHaveLength(0);
  });

  it('concurrent flush sends once', async () => {
    const [first, second, recipient] = await setup(['أحمد', 'سارة', 'منى']);
    await addSubscription(recipient!.member.id, 'https://push.example/single');
    await syncBody(first!.token, [addOp(first!, 'tomato')]);
    await syncBody(second!.token, [addOp(second!, 'onion', 1)]);
    await makeBatchesDue();

    const fake = createSender();
    const flush = createFlushHandler(fake.sender);
    const [left, right] = await Promise.all([flush(flushRequest()), flush(flushRequest())]);

    expect(left.status).toBe(200);
    expect(right.status).toBe(200);
    expect(fake.deliveries).toHaveLength(2);
    const bodies = fake.deliveries.map((delivery) => notificationBody(delivery.payload));
    expect(bodies.filter((body) => body.includes('أحمد'))).toHaveLength(1);
    expect(bodies.filter((body) => body.includes('سارة'))).toHaveLength(1);

    const { rows } = await database.client.query<{ count: number }>(
      `select count(*)::int as count from "${testSchema}".push_batch where sent_at is not null`,
    );
    expect(rows[0]?.count).toBe(2);
  });

  it('actor is excluded and revoked or unsubscribed members get nothing', async () => {
    const [actor, active, revoked] = await setup(['أحمد', 'سارة', 'منى', 'ليلى']);
    await addSubscription(actor!.member.id, 'https://push.example/actor');
    await addSubscription(active!.member.id, 'https://push.example/active');
    await addSubscription(revoked!.member.id, 'https://push.example/revoked');
    await database.client.query(
      `update "${testSchema}".member set revoked_at = now() where id = $1`,
      [revoked!.member.id],
    );
    await syncBody(actor!.token, [addOp(actor!, 'tomato')]);
    await makeBatchesDue();

    const fake = createSender();
    const flush = createFlushHandler(fake.sender);
    const response = await flush(flushRequest());

    expect(response.status).toBe(200);
    expect(fake.deliveries.map((delivery) => delivery.endpoint)).toEqual([
      'https://push.example/active',
    ]);
  });

  it('dead subscription pruned and retriable failures back off then drop', async () => {
    const [actor, dead, busy] = await setup(['أحمد', 'سارة', 'منى']);
    await addSubscription(dead!.member.id, 'https://push.example/dead');
    await addSubscription(busy!.member.id, 'https://push.example/busy');
    await syncBody(actor!.token, [addOp(actor!, 'tomato')]);
    await makeBatchesDue();

    const fake = createSender((endpoint) => (endpoint === 'https://push.example/dead' ? 410 : 429));
    const flush = createFlushHandler(fake.sender);
    const firstFlush = await flush(flushRequest());

    expect(firstFlush.status).toBe(200);
    expect(await firstFlush.json()).toMatchObject({ pruned: 1, retried: 1 });

    const { rows: subscriptions } = await database.client.query<{ count: number }>(
      `select count(*)::int as count from "${testSchema}".push_subscription
       where endpoint = 'https://push.example/dead'`,
    );
    expect(subscriptions[0]?.count).toBe(0);

    // The backoff window gates the retry: an immediate flush sends nothing.
    const sentBefore = fake.deliveries.length;
    await flush(flushRequest());
    expect(fake.deliveries).toHaveLength(sentBefore);

    const [retried] = await addBatches();
    expect(retried?.sent_at).toBeNull();
    expect(retried?.fail_count).toBe(1);
    expect(retried?.claimed_at).not.toBeNull();

    await database.client.query(
      `update "${testSchema}".push_batch
       set fail_count = 4, claimed_at = now() - interval '1 hour'
       where kind = 'add'`,
    );
    const finalFlush = await flush(flushRequest());
    expect(finalFlush.status).toBe(200);

    const [dropped] = await addBatches();
    expect(dropped?.sent_at).not.toBeNull();
    expect(dropped?.fail_count).toBe(5);
  });

  it('second trip sums into the open batch', async () => {
    const [actor] = await setup(['أحمد']);
    await syncBody(actor!.token, [addOp(actor!, 'tomato'), stateOp(actor!, 'tomato', 'bought')]);
    await syncBody(actor!.token, [finishOp(actor!)]);
    await syncBody(actor!.token, [
      addOp(actor!, 'cucumber', 1),
      stateOp(actor!, 'cucumber', 'bought'),
    ]);
    await syncBody(actor!.token, [finishOp(actor!)]);

    const { rows } = await database.client.query<{ payload: unknown }>(
      `select payload from "${testSchema}".push_batch where kind = 'trip'`,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]?.payload).toEqual({ bought: 2, total: 2 });
  });

  it('update after claim opens a new batch', async () => {
    const [actor] = await setup(['أحمد']);
    await syncBody(actor!.token, [addOp(actor!, 'tomato')]);
    await database.client.query(
      `update "${testSchema}".push_batch set claimed_at = now() where kind = 'add'`,
    );

    await syncBody(actor!.token, [addOp(actor!, 'cucumber', 1)]);

    const batches = await addBatches();
    expect(batches).toHaveLength(2);
    const claimed = batches.find((batch) => batch.claimed_at !== null);
    const open = batches.find((batch) => batch.claimed_at === null);
    expect(claimed?.payload).toEqual({ count: 1 });
    expect(open?.payload).toEqual({ count: 1 });
    expect(open?.sent_at).toBeNull();
  });

  it('trip counts come from the frozen payload', async () => {
    const [actor, recipient] = await setup(['أحمد', 'سارة']);
    await addSubscription(recipient!.member.id, 'https://push.example/recipient');
    await syncBody(actor!.token, [
      addOp(actor!, 'tomato'),
      stateOp(actor!, 'tomato', 'bought'),
      addOp(actor!, 'cucumber', 1),
      stateOp(actor!, 'cucumber', 'bought'),
      addOp(actor!, 'onion', 1),
    ]);
    await syncBody(actor!.token, [finishOp(actor!)]);
    // The Cart changed after the trip was frozen; the notification must still
    // use the counts captured when the Trip ended.
    await syncBody(actor!.token, [addOp(actor!, 'garlic', 1)]);
    await makeBatchesDue();

    const fake = createSender();
    const flush = createFlushHandler(fake.sender);
    await flush(flushRequest());

    const bodies = fake.deliveries.map((delivery) => notificationBody(delivery.payload));
    expect(bodies).toContain('أحمد: تم شراء ٢ من ٣');
  });

  it('a batch with no recipients is marked sent', async () => {
    const [actor] = await setup(['أحمد']);
    // Only the actor is subscribed: their own batch has no recipients.
    await addSubscription(actor!.member.id, 'https://push.example/actor');
    await syncBody(actor!.token, [addOp(actor!, 'tomato')]);
    await makeBatchesDue();

    const fake = createSender();
    const flush = createFlushHandler(fake.sender);
    const response = await flush(flushRequest());

    expect(response.status).toBe(200);
    expect(fake.deliveries).toHaveLength(0);
    const [batch] = await addBatches();
    expect(batch?.sent_at).not.toBeNull();
  });

  it('accepts GET as well as POST', async () => {
    const [actor, recipient] = await setup(['أحمد', 'سارة']);
    await addSubscription(recipient!.member.id, 'https://push.example/recipient');
    await syncBody(actor!.token, [addOp(actor!, 'tomato')]);
    await makeBatchesDue();

    const fake = createSender();
    const flush = createFlushHandler(fake.sender);
    const response = await flush(flushRequest('GET'));

    expect(response.status).toBe(200);
    expect(fake.deliveries).toHaveLength(1);
  });
});
