import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { AddOp, FinishTripOp, OpStatus, RemoveOp, SetNoteOp, SetStateOp } from '../shared/ops';
import { jsonRequest, setupTestDatabase, testSchema, type TestDatabase } from './_test-helpers';

const suite = describe.skipIf(!process.env.TEST_DATABASE_URL);
const setupKey = 'test-setup-key';

interface MemberSession {
  readonly token: string;
  readonly member: { readonly id: string; readonly name: string };
}

interface CartEntryResponse {
  readonly item: string;
  readonly qtySteps: number;
  readonly unit: string;
  readonly note: string;
  readonly state: string;
  readonly contributors: readonly string[];
  readonly addedAt: number;
}

interface SyncResponse {
  readonly apiVersion: number;
  readonly version: number;
  readonly ops: { readonly op_id: string; readonly status: OpStatus }[];
  readonly snapshot: {
    readonly cart: readonly CartEntryResponse[];
    readonly members: readonly { readonly id: string; readonly name: string }[];
    readonly catalog: {
      readonly categories: readonly { readonly slug: string }[];
      readonly items: readonly { readonly slug: string }[];
    };
    readonly purchaseCounts: readonly { readonly item: string; readonly count: number }[];
  } | null;
}

suite('POST /api/sync', () => {
  let database!: TestDatabase;
  let create!: typeof import('./create').POST;
  let join!: typeof import('./join').POST;
  let syncRequest!: typeof import('./sync').POST;
  let getVersion!: typeof import('./version').GET;
  let removeMember!: typeof import('./members').DELETE;
  let first!: MemberSession;
  let second!: MemberSession;
  let opCounter = 0;

  function nextOpId(kind: string): string {
    opCounter += 1;
    return `${kind}-${opCounter}`;
  }

  function addOp(member: MemberSession, item: string, deltaSteps: number, unit = 'kilo'): AddOp {
    return {
      v: 2,
      op_id: nextOpId('add'),
      actor: member.member.id,
      type: 'add',
      item,
      unit: unit as AddOp['unit'],
      deltaSteps,
    };
  }

  function setStateOp(member: MemberSession, item: string, state: string): SetStateOp {
    return {
      v: 2,
      op_id: nextOpId('state'),
      actor: member.member.id,
      type: 'set_state',
      item,
      state: state as SetStateOp['state'],
    };
  }

  function removeOp(member: MemberSession, item: string): RemoveOp {
    return { v: 2, op_id: nextOpId('remove'), actor: member.member.id, type: 'remove', item };
  }

  function finishOp(member: MemberSession): FinishTripOp {
    return { v: 2, op_id: nextOpId('finish'), actor: member.member.id, type: 'finish_trip' };
  }

  function setNoteOp(member: MemberSession, item: string, note: string): SetNoteOp {
    return { v: 2, op_id: nextOpId('note'), actor: member.member.id, type: 'set_note', item, note };
  }

  async function createFamily(): Promise<string> {
    const response = await create(jsonRequest('/api/create', 'POST', { setupKey }));
    expect(response.status).toBe(201);
    return ((await response.json()) as { link: string }).link;
  }

  async function joinMember(link: string, name: string): Promise<MemberSession> {
    const response = await join(jsonRequest('/api/join', 'POST', { name, link }));
    expect(response.status).toBe(201);
    return (await response.json()) as MemberSession;
  }

  async function seedCatalog(): Promise<void> {
    const { rows } = await database.client.query<{ id: string }>(
      `insert into "${testSchema}".category (slug, name, color) values ('veg', 'خضار', '#1f7a4d') returning id`,
    );
    for (const [slug, name, emoji] of [
      ['tomato', 'طماطم', '🍅'],
      ['cucumber', 'خيار', '🥒'],
      ['onion', 'بصل', '🧅'],
    ]) {
      await database.client.query(
        `insert into "${testSchema}".catalog_item (slug, name, emoji, category_id, default_unit) values ($1, $2, $3, $4, 'kilo')`,
        [slug, name, emoji, rows[0]?.id],
      );
    }
  }

  async function postSync(token: string, ops: unknown[], since?: number): Promise<Response> {
    const body: Record<string, unknown> = { v: 2, ops };
    if (since !== undefined) {
      body.since = since;
    }
    return syncRequest(jsonRequest('/api/sync', 'POST', body, token));
  }

  async function syncBody(token: string, ops: unknown[], since?: number): Promise<SyncResponse> {
    const response = await postSync(token, ops, since);
    expect(response.status).toBe(200);
    return (await response.json()) as SyncResponse;
  }

  async function currentCart(token: string): Promise<readonly CartEntryResponse[]> {
    const body = await syncBody(token, [], 0);
    expect(body.snapshot).not.toBeNull();
    return body.snapshot?.cart ?? [];
  }

  async function currentVersion(token: string): Promise<number> {
    const response = await getVersion(jsonRequest('/api/version', 'GET', undefined, token));
    expect(response.status).toBe(200);
    return ((await response.json()) as { version: number }).version;
  }

  beforeAll(async () => {
    process.env.SETUP_KEY = setupKey;
    database = await setupTestDatabase();
    ({ POST: create } = await import('./create'));
    ({ POST: join } = await import('./join'));
    ({ POST: syncRequest } = await import('./sync'));
    ({ GET: getVersion } = await import('./version'));
    ({ DELETE: removeMember } = await import('./members'));
  }, 60_000);

  afterAll(async () => {
    await database.teardown();
  });

  beforeEach(async () => {
    await database.truncate();
    const link = await createFamily();
    first = await joinMember(link, 'أحمد');
    second = await joinMember(link, 'سارة');
    await seedCatalog();
  });

  it('replayed batch is duplicate', async () => {
    const op = addOp(first, 'tomato', 4);
    const applied = await syncBody(first.token, [op]);

    expect(applied.ops).toEqual([{ op_id: op.op_id, status: 'applied' }]);
    expect(applied.snapshot?.cart.map((entry) => [entry.item, entry.qtySteps])).toEqual([
      ['tomato', 4],
    ]);

    const replayed = await syncBody(first.token, [op], applied.version);

    expect(replayed.ops).toEqual([{ op_id: op.op_id, status: 'duplicate' }]);
    expect(replayed.version).toBe(applied.version);
    expect(replayed.snapshot).toBeNull();

    const cart = await currentCart(first.token);
    expect(cart.map((entry) => [entry.item, entry.qtySteps])).toEqual([['tomato', 4]]);
  });

  it('concurrent adds sum', async () => {
    const [firstResponse, secondResponse] = await Promise.all([
      syncBody(first.token, [addOp(first, 'tomato', 1)]),
      syncBody(second.token, [addOp(second, 'tomato', 2)]),
    ]);

    expect(firstResponse.ops[0]?.status).toBe('applied');
    expect(secondResponse.ops[0]?.status).toBe('applied');

    const [entry] = await currentCart(first.token);
    expect(entry?.qtySteps).toBe(3);
    expect([...(entry?.contributors ?? [])].sort()).toEqual(
      [first.member.id, second.member.id].sort(),
    );
  });

  it('finish trip keeps a later add', async () => {
    await syncBody(first.token, [addOp(first, 'tomato', 4), setStateOp(first, 'tomato', 'bought')]);

    const [finished, added] = await Promise.all([
      syncBody(first.token, [finishOp(first)]),
      syncBody(second.token, [addOp(second, 'tomato', 1)]),
    ]);
    expect(finished.ops[0]?.status).toBe('applied');
    expect(added.ops[0]?.status).toBe('applied');

    const cart = await currentCart(first.token);
    expect(cart).toHaveLength(1);
    expect(cart[0]?.item).toBe('tomato');
    expect(cart[0]?.state).toBe('needed');
    // Either finish removed the Bought entry and the add recreated it, or the
    // add revived it first; both orderings keep the add.
    expect([1, 5]).toContain(cart[0]?.qtySteps);
  });

  it('add on a bought entry brings it back to needed', async () => {
    await syncBody(first.token, [addOp(first, 'tomato', 4), setStateOp(first, 'tomato', 'bought')]);

    const revived = await syncBody(first.token, [addOp(first, 'tomato', 1)]);

    expect(revived.ops[0]?.status).toBe('applied');
    const [entry] = await currentCart(first.token);
    expect(entry).toMatchObject({ item: 'tomato', qtySteps: 5, state: 'needed' });
  });

  it('unknown version is rejected', async () => {
    const response = await syncRequest(
      jsonRequest('/api/sync', 'POST', { v: 999, ops: [addOp(first, 'tomato', 1)] }, first.token),
    );

    expect(response.status).toBe(426);
    expect(await response.json()).toEqual({ error: 'update_required' });
    expect(await currentCart(first.token)).toEqual([]);
  });

  it('finish trip records counts', async () => {
    await syncBody(first.token, [
      addOp(first, 'tomato', 4),
      setStateOp(first, 'tomato', 'bought'),
      addOp(first, 'cucumber', 1),
      addOp(first, 'onion', 2),
      setStateOp(first, 'onion', 'later'),
    ]);

    const finished = await syncBody(first.token, [finishOp(first)]);
    expect(finished.ops[0]?.status).toBe('applied');

    const cart = await currentCart(first.token);
    expect(cart.map((entry) => entry.item).sort()).toEqual(['cucumber', 'onion']);

    const counts = await database.client.query<{ slug: string; count: number }>(
      `select ci.slug, pc.count from "${testSchema}".purchase_counts pc
       join "${testSchema}".catalog_item ci on ci.id = pc.item_id
       order by ci.slug`,
    );
    expect(counts.rows).toEqual([{ slug: 'tomato', count: 1 }]);

    const batches = await database.client.query<{ payload: unknown }>(
      `select payload from "${testSchema}".push_batch where kind = 'trip'`,
    );
    expect(batches.rows).toHaveLength(1);
    expect(batches.rows[0]?.payload).toEqual({ bought: 1, total: 2 });

    expect((await syncBody(first.token, [], 0)).snapshot?.purchaseCounts).toEqual([
      { item: 'tomato', count: 1 },
    ]);
  });

  it('snapshot ranks frequent purchase counts', async () => {
    await database.client.query(
      `insert into "${testSchema}".purchase_counts (item_id, count, last_at)
       select id, 2, now() - interval '1 hour' from "${testSchema}".catalog_item where slug = 'tomato'
       union all
       select id, 2, now() from "${testSchema}".catalog_item where slug = 'cucumber'
       union all
       select id, 0, now() from "${testSchema}".catalog_item where slug = 'onion'`,
    );

    const body = await syncBody(first.token, [], 0);

    expect(body.snapshot).not.toBeNull();
    expect(body.snapshot?.purchaseCounts).toEqual([
      { item: 'cucumber', count: 2 },
      { item: 'tomato', count: 2 },
    ]);
  });

  it('snapshot caps frequent counts at twenty', async () => {
    await database.client.query(
      `with veg as (select id from "${testSchema}".category where slug = 'veg')
       insert into "${testSchema}".catalog_item (slug, name, emoji, category_id, default_unit)
       select 'bulk-' || n, 'صنف ' || n, '🧺', veg.id, 'count'
       from generate_series(1, 21) n, veg`,
    );
    await database.client.query(
      `insert into "${testSchema}".purchase_counts (item_id, count)
       select id, 1 from "${testSchema}".catalog_item where slug like 'bulk-%'`,
    );

    const body = await syncBody(first.token, [], 0);

    expect(body.snapshot?.purchaseCounts).toHaveLength(20);
  });

  it('poison ops are dropped and the rest of the batch applies', async () => {
    const malformedAdd = { ...addOp(first, 'tomato', 1), deltaSteps: 1.5 };
    const batch = [
      setStateOp(first, 'tomato', 'bought'),
      addOp(first, 'missing-item', 1),
      malformedAdd,
      addOp(first, 'tomato', 4),
    ];

    const body = await syncBody(first.token, batch);

    expect(body.ops.map((ack) => ack.status)).toEqual(['dropped', 'dropped', 'dropped', 'applied']);
    const cart = await currentCart(first.token);
    expect(cart.map((entry) => [entry.item, entry.qtySteps])).toEqual([['tomato', 4]]);

    const staleUnit = await syncBody(first.token, [addOp(first, 'tomato', 1, 'count')]);
    expect(staleUnit.ops[0]?.status).toBe('dropped');
    const afterStale = await currentCart(first.token);
    expect(afterStale.map((entry) => [entry.item, entry.qtySteps])).toEqual([['tomato', 4]]);
  });

  it('remove drops a missing entry and clears a present one', async () => {
    const body = await syncBody(first.token, [
      removeOp(first, 'tomato'),
      addOp(first, 'tomato', 1),
      removeOp(first, 'tomato'),
    ]);

    expect(body.ops.map((ack) => ack.status)).toEqual(['dropped', 'applied', 'applied']);
    expect(await currentCart(first.token)).toEqual([]);
  });

  it('snapshot carries members and catalog overrides', async () => {
    const categories = await database.client.query<{ id: string; slug: string }>(
      `insert into "${testSchema}".category (slug, name, color, sort_order, seeded) values
       ('dairy', 'ألبان', '#2f6fd6', 1, true),
       ('frozen', 'مجمدات', '#2f6fd6', 2, true)
       returning id, slug`,
    );
    const dairy = categories.rows.find((row) => row.slug === 'dairy')?.id;
    const frozen = categories.rows.find((row) => row.slug === 'frozen')?.id;
    await database.client.query(
      `insert into "${testSchema}".catalog_item (slug, name, emoji, category_id, default_unit, seeded) values
       ('milk', 'لبن', '🥛', $1, 'bottle', true),
       ('peas', 'بسلة', '🫛', $2, 'bag', true)`,
      [dairy, frozen],
    );
    await database.client.query(
      `update "${testSchema}".catalog_item set hidden = true where slug = 'peas'`,
    );
    await database.client.query(
      `update "${testSchema}".category set hidden = true where slug = 'frozen'`,
    );

    const body = await syncBody(first.token, [], 0);
    expect(body.snapshot).not.toBeNull();

    expect(body.snapshot?.members.map((entry) => entry.id).sort()).toEqual(
      [first.member.id, second.member.id].sort(),
    );
    expect(body.snapshot?.catalog.items.map((item) => item.slug).sort()).toEqual([
      'cucumber',
      'onion',
      'peas',
      'tomato',
    ]);
    expect(body.snapshot?.catalog.categories.map((entry) => entry.slug).sort()).toEqual([
      'frozen',
      'veg',
    ]);
  });

  it('version matches the snapshot', async () => {
    const changed = await syncBody(first.token, [addOp(first, 'tomato', 1)], 0);
    expect(await currentVersion(first.token)).toBe(changed.version);

    const quiet = await syncBody(first.token, [], changed.version);
    expect(quiet.snapshot).toBeNull();
    expect(quiet.version).toBe(changed.version);
  });

  it('a dropped-only batch returns the snapshot at an unchanged version', async () => {
    const before = await currentVersion(first.token);
    const op = addOp(first, 'missing-item', 1);

    const body = await syncBody(first.token, [op], before);

    expect(body.ops).toEqual([{ op_id: op.op_id, status: 'dropped' }]);
    expect(body.version).toBe(before);
    expect(body.snapshot).not.toBeNull();
    expect(body.snapshot?.cart).toEqual([]);
  });

  it('a NUL note is dropped and the rest of the batch applies', async () => {
    await syncBody(first.token, [addOp(first, 'tomato', 1)]);

    const body = await syncBody(first.token, [
      setNoteOp(first, 'tomato', 'bad\u0000note'),
      addOp(first, 'tomato', 1),
    ]);

    expect(body.ops.map((ack) => ack.status)).toEqual(['dropped', 'applied']);
    const [entry] = await currentCart(first.token);
    expect(entry?.qtySteps).toBe(2);
    expect(entry?.note).toBe('');
  });

  it('an op with an unknown per-op version rejects the whole request', async () => {
    const response = await syncRequest(
      jsonRequest(
        '/api/sync',
        'POST',
        { v: 2, ops: [{ ...addOp(first, 'tomato', 1), v: 1 }] },
        first.token,
      ),
    );

    expect(response.status).toBe(426);
    expect(await response.json()).toEqual({ error: 'update_required' });
    expect(await currentCart(first.token)).toEqual([]);
  });

  it('snapshot contributors are all active members', async () => {
    await syncBody(first.token, [addOp(first, 'tomato', 1)]);
    await syncBody(second.token, [addOp(second, 'tomato', 1)]);

    const removed = await removeMember(
      jsonRequest(`/api/members?id=${second.member.id}`, 'DELETE', undefined, first.token),
    );
    expect(removed.status).toBe(204);

    const body = await syncBody(first.token, [], 0);
    expect(body.snapshot).not.toBeNull();
    const memberIds = new Set((body.snapshot?.members ?? []).map((member) => member.id));
    const contributorIds = (body.snapshot?.cart ?? []).flatMap((entry) => entry.contributors);
    expect(contributorIds).toContain(first.member.id);
    for (const id of contributorIds) {
      expect(memberIds.has(id)).toBe(true);
    }
  });

  it('snapshot carries addedAt', async () => {
    const before = Date.now();
    await syncBody(first.token, [addOp(first, 'tomato', 1)]);

    const [entry] = await currentCart(first.token);
    expect(Number.isInteger(entry?.addedAt)).toBe(true);
    expect(entry?.addedAt).toBeGreaterThanOrEqual(before);
    expect(entry?.addedAt).toBeLessThanOrEqual(Date.now());

    await syncBody(second.token, [addOp(second, 'tomato', 1)]);
    const [updated] = await currentCart(first.token);
    expect(updated?.addedAt).toBe(entry?.addedAt);
  });

  it('cart op bumps version by one and a duplicate does not', async () => {
    const before = await currentVersion(first.token);
    const op = addOp(first, 'tomato', 1);

    const applied = await syncBody(first.token, [op]);
    expect(applied.ops[0]?.status).toBe('applied');
    expect(applied.version).toBe(before + 1);

    const replayed = await syncBody(first.token, [op]);
    expect(replayed.ops[0]?.status).toBe('duplicate');
    expect(replayed.version).toBe(before + 1);
  });
});
