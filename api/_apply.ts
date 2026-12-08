import { count, eq, sql } from 'drizzle-orm';
import type {
  AddOp,
  CartOp,
  CartState,
  ItemId,
  OpStatus,
  RemoveOp,
  SetNoteOp,
  SetStateOp,
  SetUnitOp,
} from '../shared/ops';
import { cartStates, opsVersion } from '../shared/ops';
import type { UnitId } from '../shared/units';
import { clampSteps, maxSteps, units } from '../shared/units';
import type { Transaction } from './_db';
import {
  cartEntry,
  cartEntryContributor,
  catalogItem,
  opLog,
  purchaseCount,
  pushBatch,
} from './_schema';
import { bumpVersion } from './_version';

const maxOpIdLength = 100;
const maxNoteLength = 200;
const maxItemLength = 100;

/**
 * Validates one op from an untrusted phone. Returns null when the op has a
 * well-formed `op_id` but is otherwise malformed (bad fields, forged actor,
 * unknown type, out-of-bounds note, item or op_id) so the caller can ack it
 * `dropped`. Shape errors that leave nothing to ack (a non-array `ops`, a
 * non-object element, a missing or empty `op_id`) are rejected with 400 at the
 * request level, and an op whose `v` is not the current version is rejected
 * there with 426 before anything is applied.
 */
export function parseCartOp(value: unknown, memberId: string): CartOp | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }

  const op = value as Record<string, unknown>;
  if (typeof op.op_id !== 'string' || op.op_id === '' || op.op_id.length > maxOpIdLength) {
    return null;
  }
  if (op.v !== opsVersion || op.actor !== memberId) {
    return null;
  }

  const base: OpBase = { v: opsVersion, op_id: op.op_id, actor: memberId };
  switch (op.type) {
    case 'add':
      return parseAdd(base, op);
    case 'set_state':
      return parseSetState(base, op);
    case 'set_note':
      return parseSetNote(base, op);
    case 'set_unit':
      return parseSetUnit(base, op);
    case 'remove':
      return parseRemove(base, op);
    case 'finish_trip':
      return { ...base, type: 'finish_trip' };
    default:
      return null;
  }
}

/**
 * True when the request contains an op built for a different sync version.
 * The caller rejects the whole request with 426 before applying anything, so
 * the phone keeps the skewed op in its outbox instead of silently dropping it.
 */
export function hasUnsupportedOpVersion(ops: readonly unknown[]): boolean {
  return ops.some(
    (op) =>
      op !== null &&
      typeof op === 'object' &&
      !Array.isArray(op) &&
      'v' in op &&
      (op as { v: unknown }).v !== opsVersion,
  );
}

type OpBase = Pick<AddOp, 'v' | 'op_id' | 'actor'>;

function parseAdd(base: OpBase, op: Record<string, unknown>): AddOp | null {
  if (!isItem(op.item) || !isUnit(op.unit) || !isInteger(op.deltaSteps)) {
    return null;
  }
  return { ...base, type: 'add', item: op.item, unit: op.unit, deltaSteps: op.deltaSteps };
}

function parseSetState(base: OpBase, op: Record<string, unknown>): SetStateOp | null {
  if (!isItem(op.item) || !isState(op.state)) {
    return null;
  }
  return { ...base, type: 'set_state', item: op.item, state: op.state };
}

function parseSetNote(base: OpBase, op: Record<string, unknown>): SetNoteOp | null {
  if (
    !isItem(op.item) ||
    typeof op.note !== 'string' ||
    op.note.length > maxNoteLength ||
    op.note.includes('\u0000')
  ) {
    return null;
  }
  return { ...base, type: 'set_note', item: op.item, note: op.note };
}

function parseSetUnit(base: OpBase, op: Record<string, unknown>): SetUnitOp | null {
  if (!isItem(op.item) || !isUnit(op.unit) || !isInteger(op.qtySteps)) {
    return null;
  }
  return { ...base, type: 'set_unit', item: op.item, unit: op.unit, qtySteps: op.qtySteps };
}

function parseRemove(base: OpBase, op: Record<string, unknown>): RemoveOp | null {
  if (!isItem(op.item)) {
    return null;
  }
  return { ...base, type: 'remove', item: op.item };
}

function isItem(value: unknown): value is ItemId {
  return typeof value === 'string' && value !== '' && value.length <= maxItemLength;
}

function isUnit(value: unknown): value is UnitId {
  return units.some((unit) => unit.id === value);
}

function isState(value: unknown): value is CartState {
  return cartStates.some((state) => state === value);
}

function isInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value);
}

export async function applyOp(
  transaction: Transaction,
  memberId: string,
  op: CartOp,
): Promise<OpStatus> {
  const inserted = await transaction
    .insert(opLog)
    .values({ opId: op.op_id, memberId })
    .onConflictDoNothing()
    .returning({ opId: opLog.opId });

  if (inserted.length === 0) {
    return 'duplicate';
  }

  const status = await applyCartOp(transaction, memberId, op);
  if (status === 'applied') {
    await bumpVersion(transaction);
  }
  return status;
}

async function applyCartOp(
  transaction: Transaction,
  memberId: string,
  op: CartOp,
): Promise<OpStatus> {
  switch (op.type) {
    case 'add':
      return applyAdd(transaction, memberId, op);
    case 'set_state':
      return applySetState(transaction, op);
    case 'set_note':
      return applySetNote(transaction, op);
    case 'set_unit':
      return applySetUnit(transaction, memberId, op);
    case 'remove':
      return applyRemove(transaction, op);
    case 'finish_trip':
      return applyFinishTrip(transaction, memberId);
  }
}

async function resolveItemId(transaction: Transaction, slug: ItemId): Promise<string | null> {
  const [row] = await transaction
    .select({ id: catalogItem.id })
    .from(catalogItem)
    .where(eq(catalogItem.slug, slug))
    .limit(1);
  return row?.id ?? null;
}

async function applyAdd(transaction: Transaction, memberId: string, op: AddOp): Promise<OpStatus> {
  const itemId = await resolveItemId(transaction, op.item);
  if (itemId === null) {
    return 'dropped';
  }

  const limit = maxSteps(op.unit);
  // Bound the delta before it reaches int4 arithmetic; the clamp is the same
  // one the shared reducer applies client side.
  const deltaSteps = Math.min(limit, Math.max(-limit, op.deltaSteps));
  const upserted = await transaction.execute<{ id: string; qty_steps: number }>(sql`
    insert into ${cartEntry} (item_id, qty_steps, unit, note, state)
    values (${itemId}, ${clampSteps(op.unit, deltaSteps)}, ${op.unit}, '', 'needed')
    on conflict (item_id) do update set
      qty_steps = least(${limit}, greatest(0, cart_entry.qty_steps + ${deltaSteps})),
      state = 'needed',
      updated_at = now()
    where cart_entry.unit = excluded.unit
    returning id, qty_steps
  `);

  const entry = upserted.rows[0];
  if (entry === undefined) {
    return 'dropped';
  }
  if (entry.qty_steps === 0) {
    await transaction.delete(cartEntry).where(eq(cartEntry.id, entry.id));
    return 'applied';
  }

  await transaction
    .insert(cartEntryContributor)
    .values({ entryId: entry.id, memberId })
    .onConflictDoNothing();
  return 'applied';
}

async function applySetState(transaction: Transaction, op: SetStateOp): Promise<OpStatus> {
  const itemId = await resolveItemId(transaction, op.item);
  if (itemId === null) {
    return 'dropped';
  }

  const updated = await transaction
    .update(cartEntry)
    .set({ state: op.state, updatedAt: sql`now()` })
    .where(eq(cartEntry.itemId, itemId))
    .returning({ id: cartEntry.id });
  return updated.length === 0 ? 'dropped' : 'applied';
}

async function applySetNote(transaction: Transaction, op: SetNoteOp): Promise<OpStatus> {
  const itemId = await resolveItemId(transaction, op.item);
  if (itemId === null) {
    return 'dropped';
  }

  const updated = await transaction
    .update(cartEntry)
    .set({ note: op.note, updatedAt: sql`now()` })
    .where(eq(cartEntry.itemId, itemId))
    .returning({ id: cartEntry.id });
  return updated.length === 0 ? 'dropped' : 'applied';
}

async function applySetUnit(
  transaction: Transaction,
  memberId: string,
  op: SetUnitOp,
): Promise<OpStatus> {
  const itemId = await resolveItemId(transaction, op.item);
  if (itemId === null) {
    return 'dropped';
  }

  const qtySteps = clampSteps(op.unit, op.qtySteps);
  const [existing] = await transaction
    .select({ id: cartEntry.id })
    .from(cartEntry)
    .where(eq(cartEntry.itemId, itemId))
    .limit(1);

  const upserted = await transaction.execute<{ id: string; qty_steps: number }>(sql`
    insert into ${cartEntry} (item_id, qty_steps, unit, note, state)
    values (${itemId}, ${qtySteps}, ${op.unit}, '', 'needed')
    on conflict (item_id) do update set
      qty_steps = ${qtySteps},
      unit = ${op.unit},
      updated_at = now()
    returning id, qty_steps
  `);

  const entry = upserted.rows[0];
  if (entry.qty_steps === 0) {
    await transaction.delete(cartEntry).where(eq(cartEntry.id, entry.id));
    return 'applied';
  }

  if (existing === undefined) {
    await transaction
      .insert(cartEntryContributor)
      .values({ entryId: entry.id, memberId })
      .onConflictDoNothing();
  }
  return 'applied';
}

async function applyRemove(transaction: Transaction, op: RemoveOp): Promise<OpStatus> {
  const itemId = await resolveItemId(transaction, op.item);
  if (itemId === null) {
    return 'dropped';
  }

  const removed = await transaction
    .delete(cartEntry)
    .where(eq(cartEntry.itemId, itemId))
    .returning({ id: cartEntry.id });
  return removed.length === 0 ? 'dropped' : 'applied';
}

async function applyFinishTrip(transaction: Transaction, memberId: string): Promise<OpStatus> {
  const removed = await transaction
    .delete(cartEntry)
    .where(eq(cartEntry.state, 'bought'))
    .returning({ itemId: cartEntry.itemId });

  if (removed.length === 0) {
    return 'applied';
  }

  // Later entries survive the Trip, so only Bought and still-needed entries
  // belong to the trip counts frozen in the push payload.
  const bought = removed.length;
  const total = bought + (await countNeeded(transaction));
  await recordPurchases(
    transaction,
    removed.map((row) => row.itemId),
  );
  await queueTripPush(transaction, memberId, bought, total);
  return 'applied';
}

async function countNeeded(transaction: Transaction): Promise<number> {
  const [row] = await transaction
    .select({ count: count() })
    .from(cartEntry)
    .where(eq(cartEntry.state, 'needed'));
  return row?.count ?? 0;
}

async function recordPurchases(
  transaction: Transaction,
  itemIds: readonly string[],
): Promise<void> {
  await transaction
    .insert(purchaseCount)
    .values(itemIds.map((itemId) => ({ itemId, count: 1, lastAt: sql`now()` })))
    .onConflictDoUpdate({
      target: purchaseCount.itemId,
      set: { count: sql`purchase_counts.count + 1`, lastAt: sql`now()` },
    });
}

async function queueTripPush(
  transaction: Transaction,
  memberId: string,
  bought: number,
  total: number,
): Promise<void> {
  await transaction
    .insert(pushBatch)
    .values({
      kind: 'trip',
      actorId: memberId,
      payload: { bought, total },
      dueAt: sql`now() + interval '8 seconds'`,
    })
    .onConflictDoUpdate({
      target: [pushBatch.actorId, pushBatch.kind],
      targetWhere: sql`sent_at is null`,
      set: { payload: sql`excluded.payload`, dueAt: sql`excluded.due_at` },
    });
}
