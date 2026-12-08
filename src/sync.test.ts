import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import type { AddOp } from '../shared/ops';
import {
  clearLocalData,
  db,
  getSetting,
  readSession,
  saveSession,
  writePurchaseCounts,
  writeSetting,
} from './db';
import { createSyncClient, submitCatalogOp, submitOp } from './sync';

const session = { token: 'tok-123', memberId: 'member-1', memberName: 'Mona' };

interface SyncRequest {
  readonly v: number;
  readonly since?: number;
  readonly ops: readonly { readonly op_id: string; readonly v: number; readonly actor: string }[];
}

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function requestBody(init: RequestInit | undefined): SyncRequest {
  return JSON.parse(String(init?.body)) as SyncRequest;
}

function snapshotWithTomato(
  qtySteps: number,
  purchaseCounts: readonly { readonly item: string; readonly count: number }[] = [],
) {
  return {
    cart: [
      {
        item: 'tomato',
        qtySteps,
        unit: 'kilo',
        note: '',
        state: 'needed',
        contributors: [session.memberId],
        addedAt: 1,
      },
    ],
    members: [{ id: session.memberId, name: session.memberName }],
    catalog: { categories: [], items: [] },
    purchaseCounts,
  };
}

describe('sync client', () => {
  beforeEach(async () => {
    await clearLocalData();
    await saveSession(session);
  });

  it('lost response does not double count', async () => {
    const sentRequests: SyncRequest[] = [];
    let calls = 0;
    const fakeFetch: typeof fetch = async (_input, init) => {
      const request = requestBody(init);
      sentRequests.push(request);
      calls += 1;
      if (calls === 1) {
        throw new TypeError('network down');
      }
      return jsonResponse(200, {
        apiVersion: 2,
        version: 2,
        ops: request.ops.map((op) => ({ op_id: op.op_id, status: 'duplicate' })),
        snapshot: snapshotWithTomato(1),
      });
    };
    const client = createSyncClient({ fetch: fakeFetch });

    await submitOp({
      type: 'add',
      item: 'tomato',
      unit: 'kilo',
      deltaSteps: 1,
    });
    expect((await db.cart.get('tomato'))?.qtySteps).toBe(1);

    await client.syncNow();
    expect(client.getState().offline).toBe(true);
    expect(await db.outbox.count()).toBe(1);
    expect((await db.outbox.toArray())[0]?.status).toBe('pending');

    await client.syncNow();
    expect(sentRequests.map((request) => request.ops[0]?.op_id)).toHaveLength(2);
    expect(sentRequests[0]?.ops[0]?.op_id).toBe(sentRequests[1]?.ops[0]?.op_id);
    expect(sentRequests[0]?.v).toBe(2);
    expect(sentRequests[0]?.ops[0]?.v).toBe(2);
    expect(sentRequests[0]?.ops[0]?.actor).toBe(session.memberId);

    expect((await db.cart.get('tomato'))?.qtySteps).toBe(1);
    expect(await db.outbox.count()).toBe(0);
    expect(client.getState().offline).toBe(false);
  });

  it('snapshot merge keeps unacked ops', async () => {
    const fakeFetch: typeof fetch = async (_input, init) => {
      const request = requestBody(init);
      await submitOp({
        type: 'add',
        item: 'tomato',
        unit: 'kilo',
        deltaSteps: 2,
      });
      return jsonResponse(200, {
        apiVersion: 2,
        version: 9,
        ops: request.ops.map((op) => ({ op_id: op.op_id, status: 'dropped' })),
        snapshot: snapshotWithTomato(5),
      });
    };
    const client = createSyncClient({ fetch: fakeFetch });

    await submitOp({
      type: 'add',
      item: 'tomato',
      unit: 'kilo',
      deltaSteps: 1,
    });
    await client.syncNow();

    expect((await db.cart.get('tomato'))?.qtySteps).toBe(7);
    expect((await db.cart.get('tomato'))?.addedAt).toBe(1);
    const outbox = await db.outbox.toArray();
    expect(outbox).toHaveLength(1);
    expect(outbox[0]?.op).toEqual(
      expect.objectContaining({ type: 'add', item: 'tomato', deltaSteps: 2 }),
    );
    expect(outbox[0]?.status).toBe('pending');
    expect(await getSetting('version')).toBe(9);
  });

  it('replayed optimistic adds keep their queued time', async () => {
    const queuedAt = 1_234;
    const op: AddOp = {
      v: 2,
      op_id: 'ghost-op',
      actor: session.memberId,
      type: 'add',
      item: 'ghost',
      unit: 'kilo',
      deltaSteps: 1,
    };
    await db.outbox.add({ opId: op.op_id, status: 'pending', op, queuedAt });

    const fakeFetch: typeof fetch = async () =>
      jsonResponse(200, {
        apiVersion: 2,
        version: 7,
        ops: [],
        snapshot: {
          cart: [],
          members: [],
          catalog: { categories: [], items: [] },
          purchaseCounts: [],
        },
      });
    const client = createSyncClient({ fetch: fakeFetch });

    await client.syncNow();

    expect((await db.cart.get('ghost'))?.addedAt).toBe(queuedAt);
    expect(await db.outbox.count()).toBe(1);
  });

  it('a dropped ack with an unchanged version reverts the optimistic cart row', async () => {
    let sentSince: number | undefined;
    const fakeFetch: typeof fetch = async (_input, init) => {
      const request = requestBody(init);
      sentSince = request.since;
      return jsonResponse(200, {
        apiVersion: 2,
        version: 4,
        ops: request.ops.map((op) => ({ op_id: op.op_id, status: 'dropped' })),
        snapshot: {
          cart: [],
          members: [],
          catalog: { categories: [], items: [] },
          purchaseCounts: [],
        },
      });
    };
    await writeSetting('version', 4);
    const client = createSyncClient({ fetch: fakeFetch });

    await submitOp({ type: 'add', item: 'ghost', unit: 'kilo', deltaSteps: 1 });
    expect((await db.cart.get('ghost'))?.qtySteps).toBe(1);

    await client.syncNow();

    expect(sentSince).toBe(4);
    expect(await db.cart.count()).toBe(0);
    expect(await db.outbox.count()).toBe(0);
    expect(await getSetting('version')).toBe(4);
  });

  it('only 401 clears local data', async () => {
    let status = 500;
    const fakeFetch: typeof fetch = async () => jsonResponse(status, { error: 'internal_error' });
    const client = createSyncClient({ fetch: fakeFetch });

    await submitOp({
      type: 'add',
      item: 'tomato',
      unit: 'kilo',
      deltaSteps: 1,
    });
    await writeSetting('theme', 'dark');
    await writePurchaseCounts([{ item: 'rice', count: 3 }]);

    await client.syncNow();
    expect(client.getState().offline).toBe(true);
    expect(await db.cart.count()).toBe(1);
    expect(await db.outbox.count()).toBe(1);
    expect(await getSetting('token')).toBe(session.token);
    expect(await getSetting('theme')).toBe('dark');

    status = 401;
    await client.syncNow();
    expect(await db.cart.count()).toBe(0);
    expect(await db.outbox.count()).toBe(0);
    expect(await db.members.count()).toBe(0);
    expect(await db.catalogOverrides.count()).toBe(0);
    expect(await db.purchaseCounts.count()).toBe(0);
    expect(await db.settings.count()).toBe(0);
    expect(await readSession()).toBeNull();
  });

  it('late sync response after sign-out writes nothing', async () => {
    const fakeFetch: typeof fetch = async (_input, init) => {
      const request = requestBody(init);
      await clearLocalData();
      return jsonResponse(200, {
        apiVersion: 2,
        version: 4,
        ops: request.ops.map((op) => ({ op_id: op.op_id, status: 'applied' })),
        snapshot: snapshotWithTomato(3),
      });
    };
    const client = createSyncClient({ fetch: fakeFetch });

    await submitOp({ type: 'add', item: 'tomato', unit: 'kilo', deltaSteps: 1 });
    await client.syncNow();

    expect(await db.cart.count()).toBe(0);
    expect(await db.outbox.count()).toBe(0);
    expect(await getSetting('version')).toBeUndefined();
    expect(await readSession()).toBeNull();
  });

  it('426 keeps the outbox and asks for an update', async () => {
    const fakeFetch: typeof fetch = async () => jsonResponse(426, { error: 'update_required' });
    const client = createSyncClient({ fetch: fakeFetch });

    await submitOp({
      type: 'add',
      item: 'tomato',
      unit: 'kilo',
      deltaSteps: 1,
    });
    await client.syncNow();

    expect(client.getState().updateRequired).toBe(true);
    expect(await db.cart.count()).toBe(1);
    expect(await db.outbox.count()).toBe(1);
    expect((await db.outbox.toArray())[0]?.status).toBe('pending');
  });

  it('settings survive a snapshot', async () => {
    const fakeFetch: typeof fetch = async () =>
      jsonResponse(200, {
        apiVersion: 2,
        version: 3,
        ops: [],
        snapshot: snapshotWithTomato(2),
      });
    await writeSetting('theme', 'dark');
    const client = createSyncClient({ fetch: fakeFetch });

    await client.syncNow();

    expect(await getSetting('theme')).toBe('dark');
    expect(await getSetting('token')).toBe(session.token);
    expect(await getSetting('version')).toBe(3);
    expect(await db.members.get(session.memberId)).toEqual({
      id: session.memberId,
      name: session.memberName,
    });
  });

  it('version polling fetches a snapshot only when the version changes', async () => {
    await writeSetting('version', 1);
    let serverVersion = 1;
    const requests: { path: string; body?: SyncRequest }[] = [];
    const fakeFetch: typeof fetch = async (input, init) => {
      const path = String(input);
      requests.push({ path, body: init?.method === 'POST' ? requestBody(init) : undefined });
      if (path === '/api/version') {
        return jsonResponse(200, { version: serverVersion, apiVersion: 2 });
      }
      return jsonResponse(200, {
        apiVersion: 2,
        version: serverVersion,
        ops: [],
        snapshot: snapshotWithTomato(2),
      });
    };
    const client = createSyncClient({ fetch: fakeFetch });

    await client.poll();
    expect(requests.map((request) => request.path)).toEqual(['/api/version']);

    serverVersion = 2;
    await client.poll();
    expect(requests.map((request) => request.path)).toEqual([
      '/api/version',
      '/api/version',
      '/api/sync',
    ]);
    expect(requests[2]?.body?.since).toBe(1);
  });

  it('unit change resets the entry to one step', async () => {
    await submitOp({ type: 'add', item: 'tomato', unit: 'kilo', deltaSteps: 2 });
    await submitOp({ type: 'set_unit', item: 'tomato', unit: 'liter' });

    const last = (await db.outbox.toArray()).at(-1);
    expect(last?.op).toMatchObject({ type: 'set_unit', unit: 'liter', qtySteps: 1 });
    const entry = await db.cart.get('tomato');
    expect(entry?.unit).toBe('liter');
    expect(entry?.qtySteps).toBe(1);
  });

  it('rejects fractional steps', async () => {
    await expect(
      submitOp({ type: 'add', item: 'tomato', unit: 'kilo', deltaSteps: 1.5 }),
    ).rejects.toThrow();
    expect(await db.cart.count()).toBe(0);
    expect(await db.outbox.count()).toBe(0);
  });

  it('replaces frequent purchase counts from the snapshot', async () => {
    let counts = [{ item: 'rice', count: 4 }];
    const fakeFetch: typeof fetch = async () =>
      jsonResponse(200, {
        apiVersion: 2,
        version: 3,
        ops: [],
        snapshot: snapshotWithTomato(2, counts),
      });
    const client = createSyncClient({ fetch: fakeFetch });

    await client.syncNow();
    expect(await db.purchaseCounts.toArray()).toEqual([{ item: 'rice', count: 4, rank: 0 }]);

    counts = [{ item: 'tomato', count: 2 }];
    await client.syncNow();
    expect(await db.purchaseCounts.toArray()).toEqual([{ item: 'tomato', count: 2, rank: 0 }]);
  });

  it('queues a catalog add without applying it to the cart', async () => {
    await submitCatalogOp({
      type: 'catalog_add',
      name: 'نوتيلا',
      emoji: '🍫',
      category: 'other',
      unit: 'box',
    });

    const [row] = await db.outbox.toArray();
    expect(row?.op).toMatchObject({
      type: 'catalog_add',
      name: 'نوتيلا',
      actor: session.memberId,
      v: 2,
    });
    expect(await db.cart.count()).toBe(0);
  });

  it('a pending catalog add does not break the cart merge', async () => {
    const fakeFetch: typeof fetch = async () =>
      jsonResponse(200, {
        apiVersion: 2,
        version: 2,
        ops: [],
        snapshot: snapshotWithTomato(1),
      });
    const client = createSyncClient({ fetch: fakeFetch });

    await submitCatalogOp({
      type: 'catalog_add',
      name: 'نوتيلا',
      emoji: '🍫',
      category: 'other',
      unit: 'box',
    });
    await client.syncNow();

    expect(client.getState().offline).toBe(false);
    expect((await db.cart.get('tomato'))?.qtySteps).toBe(1);
    expect(await db.outbox.count()).toBe(1);
  });
});
