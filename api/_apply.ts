import { randomUUID } from 'node:crypto';
import { count, eq, sql } from 'drizzle-orm';
import { isSingleEmoji } from '../shared/catalog.js';
import type {
  AddOp,
  CartState,
  CatalogAddOp,
  CatalogEditOp,
  CatalogHideOp,
  CatalogRestoreOp,
  CategoryAddOp,
  CategoryEditOp,
  CategoryId,
  ItemId,
  OpStatus,
  RemoveOp,
  SetNoteOp,
  SetStateOp,
  SetUnitOp,
  SyncOp,
} from '../shared/ops.js';
import { cartStates, opsVersion } from '../shared/ops.js';
import type { UnitId } from '../shared/units.js';
import { clampSteps, maxSteps, units } from '../shared/units.js';
import type { Transaction } from './_db.js';
import {
  cartEntry,
  cartEntryContributor,
  catalogItem,
  category,
  opLog,
  purchaseCount,
  pushBatch,
} from './_schema.js';
import { bumpVersion } from './_version.js';

const maxOpIdLength = 100;
const maxNoteLength = 200;
const maxItemLength = 100;
const maxNameLength = 80;
const hexColor = /^#[0-9a-f]{6}$/i;

/**
 * Validates one op from an untrusted phone. Returns null when the op has a
 * well-formed `op_id` but is otherwise malformed (bad fields, forged actor,
 * unknown type, out-of-bounds name, note, colour, item, category or op_id, an
 * emoji that is not one grapheme) so the caller can ack it
 * `dropped`. Shape errors that leave nothing to ack (a non-array `ops`, a
 * non-object element, a missing or empty `op_id`) are rejected with 400 at the
 * request level, and an op whose `v` is not the current version is rejected
 * there with 426 before anything is applied.
 */
export function parseCartOp(value: unknown, memberId: string): SyncOp | null {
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
    case 'catalog_add':
      return parseCatalogAdd(base, op);
    case 'catalog_edit':
      return parseCatalogEdit(base, op);
    case 'catalog_hide':
      return parseCatalogHide(base, op);
    case 'catalog_restore':
      return parseCatalogRestore(base, op);
    case 'category_add':
      return parseCategoryAdd(base, op);
    case 'category_edit':
      return parseCategoryEdit(base, op);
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

function parseCatalogAdd(base: OpBase, op: Record<string, unknown>): CatalogAddOp | null {
  const name = parseName(op.name);
  if (name === null || !isEmoji(op.emoji) || !isCategory(op.category) || !isUnit(op.unit)) {
    return null;
  }
  if (op.qtySteps !== undefined && (!isInteger(op.qtySteps) || op.qtySteps < 1)) {
    return null;
  }
  return {
    ...base,
    type: 'catalog_add',
    name,
    emoji: op.emoji,
    category: op.category,
    unit: op.unit,
    ...(op.qtySteps === undefined ? {} : { qtySteps: op.qtySteps }),
  };
}

function parseCatalogEdit(base: OpBase, op: Record<string, unknown>): CatalogEditOp | null {
  const name = parseName(op.name);
  if (
    !isItem(op.item) ||
    name === null ||
    !isEmoji(op.emoji) ||
    !isCategory(op.category) ||
    !isUnit(op.unit)
  ) {
    return null;
  }
  return {
    ...base,
    type: 'catalog_edit',
    item: op.item,
    name,
    emoji: op.emoji,
    category: op.category,
    unit: op.unit,
  };
}

function parseCatalogHide(base: OpBase, op: Record<string, unknown>): CatalogHideOp | null {
  if (!isItem(op.item)) {
    return null;
  }
  return { ...base, type: 'catalog_hide', item: op.item };
}

function parseCatalogRestore(base: OpBase, op: Record<string, unknown>): CatalogRestoreOp | null {
  if (!isItem(op.item)) {
    return null;
  }
  return { ...base, type: 'catalog_restore', item: op.item };
}

function parseCategoryAdd(base: OpBase, op: Record<string, unknown>): CategoryAddOp | null {
  const name = parseName(op.name);
  if (name === null || !isColor(op.color)) {
    return null;
  }
  return { ...base, type: 'category_add', name, color: op.color };
}

function parseCategoryEdit(base: OpBase, op: Record<string, unknown>): CategoryEditOp | null {
  const name = parseName(op.name);
  if (!isCategory(op.category) || name === null || !isColor(op.color)) {
    return null;
  }
  return { ...base, type: 'category_edit', category: op.category, name, color: op.color };
}

function parseName(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const name = value.trim();
  if (name === '' || name.length > maxNameLength || name.includes('\u0000')) {
    return null;
  }
  return name;
}

function isItem(value: unknown): value is ItemId {
  return typeof value === 'string' && value !== '' && value.length <= maxItemLength;
}

function isCategory(value: unknown): value is CategoryId {
  return isItem(value);
}

function isUnit(value: unknown): value is UnitId {
  return units.some((unit) => unit.id === value);
}

function isState(value: unknown): value is CartState {
  return cartStates.some((state) => state === value);
}

function isEmoji(value: unknown): value is string {
  return typeof value === 'string' && isSingleEmoji(value);
}

function isColor(value: unknown): value is string {
  return typeof value === 'string' && hexColor.test(value);
}

function isInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value);
}

export async function applyOp(
  transaction: Transaction,
  memberId: string,
  op: SyncOp,
): Promise<OpStatus> {
  const inserted = await transaction
    .insert(opLog)
    .values({ opId: op.op_id, memberId })
    .onConflictDoNothing()
    .returning({ opId: opLog.opId });

  if (inserted.length === 0) {
    return 'duplicate';
  }

  const status = await applySyncOp(transaction, memberId, op);
  if (status === 'applied') {
    await bumpVersion(transaction);
  }
  return status;
}

async function applySyncOp(
  transaction: Transaction,
  memberId: string,
  op: SyncOp,
): Promise<OpStatus> {
  switch (op.type) {
    case 'catalog_add':
      return applyCatalogAdd(transaction, memberId, op);
    case 'catalog_edit':
      return applyCatalogEdit(transaction, op);
    case 'catalog_hide':
      return applyCatalogHide(transaction, op);
    case 'catalog_restore':
      return applyCatalogRestore(transaction, op);
    case 'category_add':
      return applyCategoryAdd(transaction, op);
    case 'category_edit':
      return applyCategoryEdit(transaction, op);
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

async function applyCatalogAdd(
  transaction: Transaction,
  memberId: string,
  op: CatalogAddOp,
): Promise<OpStatus> {
  const categoryId = await resolveCategoryId(transaction, op.category);
  if (categoryId === null) {
    return 'dropped';
  }

  const slug = generatedSlug('item');
  await transaction.insert(catalogItem).values({
    slug,
    name: op.name,
    emoji: op.emoji,
    categoryId,
    defaultUnit: op.unit,
    seeded: false,
  });
  if (op.qtySteps === undefined) {
    return 'applied';
  }
  return applyAdd(transaction, memberId, {
    v: op.v,
    op_id: op.op_id,
    actor: op.actor,
    type: 'add',
    item: slug,
    unit: op.unit,
    deltaSteps: op.qtySteps,
  });
}

async function applyCatalogEdit(transaction: Transaction, op: CatalogEditOp): Promise<OpStatus> {
  const categoryId = await resolveCategoryId(transaction, op.category);
  if (categoryId === null) {
    return 'dropped';
  }

  const updated = await transaction
    .update(catalogItem)
    .set({
      name: op.name,
      emoji: op.emoji,
      categoryId,
      defaultUnit: op.unit,
      overridden: true,
    })
    .where(eq(catalogItem.slug, op.item))
    .returning({ id: catalogItem.id });
  return updated.length === 0 ? 'dropped' : 'applied';
}

async function applyCatalogHide(transaction: Transaction, op: CatalogHideOp): Promise<OpStatus> {
  const updated = await transaction
    .update(catalogItem)
    .set({ hidden: true })
    .where(eq(catalogItem.slug, op.item))
    .returning({ id: catalogItem.id });
  return updated.length === 0 ? 'dropped' : 'applied';
}

async function applyCatalogRestore(
  transaction: Transaction,
  op: CatalogRestoreOp,
): Promise<OpStatus> {
  const updated = await transaction
    .update(catalogItem)
    .set({ hidden: false })
    .where(eq(catalogItem.slug, op.item))
    .returning({ id: catalogItem.id });
  return updated.length === 0 ? 'dropped' : 'applied';
}

async function applyCategoryAdd(transaction: Transaction, op: CategoryAddOp): Promise<OpStatus> {
  const [row] = await transaction
    .select({ maxSortOrder: sql<number>`coalesce(max(${category.sortOrder}), -1)` })
    .from(category);

  await transaction.insert(category).values({
    slug: generatedSlug('category'),
    name: op.name,
    color: op.color,
    sortOrder: (row?.maxSortOrder ?? -1) + 1,
    seeded: false,
  });
  return 'applied';
}

async function applyCategoryEdit(transaction: Transaction, op: CategoryEditOp): Promise<OpStatus> {
  const updated = await transaction
    .update(category)
    .set({ name: op.name, color: op.color, overridden: true })
    .where(eq(category.slug, op.category))
    .returning({ id: category.id });
  return updated.length === 0 ? 'dropped' : 'applied';
}

function generatedSlug(kind: 'item' | 'category'): string {
  return `custom-${kind}-${randomUUID()}`;
}

async function resolveCategoryId(
  transaction: Transaction,
  slug: CategoryId,
): Promise<string | null> {
  const [row] = await transaction
    .select({ id: category.id })
    .from(category)
    .where(eq(category.slug, slug))
    .limit(1);
  return row?.id ?? null;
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

  const limit = maxSteps;
  // Bound the delta before it reaches int4 arithmetic; the clamp is the same
  // one the shared reducer applies client side.
  const deltaSteps = Math.min(limit, Math.max(-limit, op.deltaSteps));
  const upserted = await transaction.execute<{ id: string; qty_steps: number }>(sql`
    insert into ${cartEntry} (item_id, qty_steps, unit, note, state)
    values (${itemId}, ${clampSteps(deltaSteps)}, ${op.unit}, '', 'needed')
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

  if (op.deltaSteps > 0) {
    await queueAddPush(transaction, memberId);
  }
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

  const qtySteps = clampSteps(op.qtySteps);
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
      targetWhere: sql`sent_at is null and claimed_at is null`,
      // A second finish inside the pause sums into the same trip; a claimed
      // batch no longer matches the open-batch index, so it is never edited.
      set: {
        payload: sql`jsonb_build_object(
          'bought', coalesce((${pushBatch.payload}->>'bought')::int, 0)
            + coalesce((excluded.payload->>'bought')::int, 0),
          'total', coalesce((${pushBatch.payload}->>'total')::int, 0)
            + coalesce((excluded.payload->>'total')::int, 0)
        )`,
        dueAt: sql`now() + interval '8 seconds'`,
      },
    });
}

async function queueAddPush(transaction: Transaction, memberId: string): Promise<void> {
  await transaction
    .insert(pushBatch)
    .values({
      kind: 'add',
      actorId: memberId,
      payload: { count: 1 },
      dueAt: sql`now() + interval '8 seconds'`,
    })
    .onConflictDoUpdate({
      target: [pushBatch.actorId, pushBatch.kind],
      targetWhere: sql`sent_at is null and claimed_at is null`,
      // Every applied add restarts the pause, so one batch covers a burst.
      set: {
        payload: sql`jsonb_build_object(
          'count', coalesce((${pushBatch.payload}->>'count')::int, 0) + 1
        )`,
        dueAt: sql`now() + interval '8 seconds'`,
      },
    });
}
