import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { afterEach, describe, expect, it } from 'vitest';
import type { AddOp } from '../shared/ops';
import { db } from './db';

const databaseName = 'talabatna';
const outboxOp: AddOp = {
  v: 2,
  op_id: 'op-1',
  actor: 'member-1',
  type: 'add',
  item: 'tomato',
  unit: 'kilo',
  deltaSteps: 1,
};

interface LegacyCartRow {
  item: string;
  qtySteps: number;
  unit: string;
  note: string;
  state: string;
  contributors: string[];
}

function newLegacyDatabase(version: 2 | 3): Dexie {
  const legacy = new Dexie(databaseName);
  legacy.version(1).stores({
    cart: 'item',
    members: 'id',
    catalogOverrides: 'id, kind',
    outbox: '++seq, status',
    settings: 'key',
  });
  legacy.version(2).stores({ purchaseCounts: 'item' });
  if (version === 3) {
    legacy.version(3).stores({ cartTimes: 'item' });
  }
  return legacy;
}

async function seedOutbox(legacy: Dexie): Promise<void> {
  await legacy.table('outbox').add({
    opId: outboxOp.op_id,
    status: 'pending',
    op: outboxOp,
    queuedAt: 1,
  });
}

async function seedVersion2(cart: readonly LegacyCartRow[]): Promise<void> {
  const legacy = newLegacyDatabase(2);
  await legacy.open();
  await legacy.table('cart').bulkPut([...cart]);
  await seedOutbox(legacy);
  legacy.close();
}

async function seedVersion3(
  cart: readonly LegacyCartRow[],
  times: readonly { item: string; addedAt: number }[],
): Promise<void> {
  const legacy = newLegacyDatabase(3);
  await legacy.open();
  await legacy.table('cart').bulkPut([...cart]);
  await legacy.table('cartTimes').bulkPut([...times]);
  await seedOutbox(legacy);
  legacy.close();
}

function cartRow(item: string): LegacyCartRow {
  return { item, qtySteps: 1, unit: 'kilo', note: '', state: 'needed', contributors: ['m-1'] };
}

describe('database versions', () => {
  afterEach(async () => {
    db.close();
    await Dexie.delete(databaseName);
  });

  it('version 4 drops cartTimes and keeps cart and outbox', async () => {
    await seedVersion3(
      [cartRow('tomato'), cartRow('milk')],
      [
        { item: 'tomato', addedAt: 1_111 },
        { item: 'milk', addedAt: 2_222 },
      ],
    );

    await db.open();

    expect(db.tables.map((table) => table.name)).not.toContain('cartTimes');
    expect((await db.cart.get('tomato'))?.addedAt).toBe(1_111);
    expect((await db.cart.get('milk'))?.addedAt).toBe(2_222);
    expect(await db.outbox.count()).toBe(1);
    expect((await db.outbox.toArray())[0]).toMatchObject({ opId: 'op-1', status: 'pending' });
  });

  it('version 4 fills a missing addedAt with the local time', async () => {
    await seedVersion3([cartRow('onion')], []);
    const before = Date.now();

    await db.open();

    expect((await db.cart.get('onion'))?.addedAt).toBeGreaterThanOrEqual(before);
  });

  it('version 4 upgrade from version 2 keeps cart and outbox', async () => {
    await seedVersion2([cartRow('tomato')]);
    const before = Date.now();

    await db.open();

    expect(db.tables.map((table) => table.name)).not.toContain('cartTimes');
    expect((await db.cart.get('tomato'))?.addedAt).toBeGreaterThanOrEqual(before);
    expect(await db.outbox.count()).toBe(1);
    expect((await db.outbox.toArray())[0]).toMatchObject({ opId: 'op-1', status: 'pending' });
  });
});
