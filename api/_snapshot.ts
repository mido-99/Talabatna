import { desc, eq, gt, isNull, or } from 'drizzle-orm';
import type { CartState } from '../shared/ops.js';
import type { CartEntry } from '../shared/reducer.js';
import type { UnitId } from '../shared/units.js';
import type { Transaction } from './_db.js';
import { getDb } from './_db.js';
import {
  cartEntry,
  cartEntryContributor,
  catalogItem,
  category,
  member,
  meta,
  purchaseCount,
} from './_schema.js';

export interface SnapshotCategory {
  readonly slug: string;
  readonly name: string;
  readonly color: string;
  readonly sortOrder: number;
  readonly hidden: boolean;
}

export interface SnapshotItem {
  readonly slug: string;
  readonly name: string;
  readonly emoji: string;
  readonly categorySlug: string;
  readonly defaultUnit: UnitId;
  readonly hidden: boolean;
}

export interface SnapshotMember {
  readonly id: string;
  readonly name: string;
}

export interface SnapshotPurchaseCount {
  readonly item: string;
  readonly count: number;
}

/** A Cart entry plus the server's `created_at` as epoch milliseconds. */
export interface SnapshotCartEntry extends CartEntry {
  readonly addedAt: number;
}

export interface Snapshot {
  readonly cart: readonly SnapshotCartEntry[];
  readonly members: readonly SnapshotMember[];
  readonly catalog: {
    readonly categories: readonly SnapshotCategory[];
    readonly items: readonly SnapshotItem[];
  };
  readonly purchaseCounts: readonly SnapshotPurchaseCount[];
}

export interface FamilyState {
  readonly version: number;
  readonly snapshot: Snapshot;
}

/**
 * Reads the version and everything the phone cannot get from the bundled
 * catalog in one REPEATABLE READ transaction, so the returned version always
 * describes exactly the returned snapshot.
 *
 * The snapshot also carries the ranked `purchaseCounts` that feed the Add
 * page's Frequent section; `finish_trip` writes them and bumps the version in
 * the same transaction, so a count change always ships with a new version.
 *
 * Client merge contract: a bundled seeded item or Category that is absent from
 * the snapshot is pristine and must be shown with its seed values (a restored
 * item drops out of the snapshot). A seeded row that is present overlays its
 * overridden fields onto the bundled row by slug and keeps the bundled aliases.
 */
export async function readSnapshot(): Promise<FamilyState> {
  return getDb().transaction(
    async (transaction) => {
      const version = await readVersion(transaction);
      const cart = groupContributors(
        await readEntries(transaction),
        await readContributors(transaction),
      );

      return {
        version,
        snapshot: {
          cart,
          members: await readMembers(transaction),
          catalog: {
            categories: await readCategories(transaction),
            items: await readItems(transaction),
          },
          purchaseCounts: await readPurchaseCounts(transaction),
        },
      };
    },
    { isolationLevel: 'repeatable read' },
  );
}

const purchaseCountLimit = 20;

/**
 * The Frequent section's items, already ranked for every phone: the most
 * bought items first, ties broken by the most recent purchase. Only items the
 * Family actually bought at least once travel.
 */
async function readPurchaseCounts(transaction: Transaction): Promise<SnapshotPurchaseCount[]> {
  return transaction
    .select({ item: catalogItem.slug, count: purchaseCount.count })
    .from(purchaseCount)
    .innerJoin(catalogItem, eq(purchaseCount.itemId, catalogItem.id))
    .where(gt(purchaseCount.count, 0))
    .orderBy(desc(purchaseCount.count), desc(purchaseCount.lastAt))
    .limit(purchaseCountLimit);
}

async function readVersion(transaction: Transaction): Promise<number> {
  const [row] = await transaction
    .select({ version: meta.version })
    .from(meta)
    .where(eq(meta.id, 1))
    .limit(1);
  return row?.version ?? 0;
}

interface EntryRow {
  readonly entryId: string;
  readonly item: string;
  readonly qtySteps: number;
  readonly unit: string;
  readonly note: string;
  readonly state: string;
  readonly createdAt: Date;
}

interface ContributorRow {
  readonly entryId: string;
  readonly memberId: string;
}

async function readEntries(transaction: Transaction): Promise<EntryRow[]> {
  return transaction
    .select({
      entryId: cartEntry.id,
      item: catalogItem.slug,
      qtySteps: cartEntry.qtySteps,
      unit: cartEntry.unit,
      note: cartEntry.note,
      state: cartEntry.state,
      createdAt: cartEntry.createdAt,
    })
    .from(cartEntry)
    .innerJoin(catalogItem, eq(cartEntry.itemId, catalogItem.id))
    .orderBy(cartEntry.createdAt);
}

async function readContributors(transaction: Transaction): Promise<ContributorRow[]> {
  return transaction
    .select({
      entryId: cartEntryContributor.entryId,
      memberId: cartEntryContributor.memberId,
    })
    .from(cartEntryContributor)
    .innerJoin(member, eq(cartEntryContributor.memberId, member.id))
    .where(isNull(member.revokedAt))
    .orderBy(cartEntryContributor.firstAddedAt);
}

async function readMembers(transaction: Transaction): Promise<SnapshotMember[]> {
  return transaction
    .select({ id: member.id, name: member.name })
    .from(member)
    .where(isNull(member.revokedAt))
    .orderBy(member.createdAt);
}

async function readCategories(transaction: Transaction): Promise<SnapshotCategory[]> {
  return transaction
    .select({
      slug: category.slug,
      name: category.name,
      color: category.color,
      sortOrder: category.sortOrder,
      hidden: category.hidden,
    })
    .from(category)
    .where(or(eq(category.seeded, false), eq(category.hidden, true), eq(category.overridden, true)))
    .orderBy(category.sortOrder, category.slug);
}

async function readItems(transaction: Transaction): Promise<SnapshotItem[]> {
  const items = await transaction
    .select({
      slug: catalogItem.slug,
      name: catalogItem.name,
      emoji: catalogItem.emoji,
      categorySlug: category.slug,
      defaultUnit: catalogItem.defaultUnit,
      hidden: catalogItem.hidden,
    })
    .from(catalogItem)
    .innerJoin(category, eq(catalogItem.categoryId, category.id))
    .where(
      or(
        eq(catalogItem.seeded, false),
        eq(catalogItem.hidden, true),
        eq(catalogItem.overridden, true),
      ),
    )
    .orderBy(catalogItem.slug);
  return items.map((item) => ({ ...item, defaultUnit: item.defaultUnit as UnitId }));
}

function groupContributors(
  entries: readonly EntryRow[],
  contributors: readonly ContributorRow[],
): SnapshotCartEntry[] {
  const byEntry = new Map<string, string[]>();
  for (const contributor of contributors) {
    const list = byEntry.get(contributor.entryId);
    if (list === undefined) {
      byEntry.set(contributor.entryId, [contributor.memberId]);
    } else {
      list.push(contributor.memberId);
    }
  }

  return entries.map((entry) => ({
    item: entry.item,
    qtySteps: entry.qtySteps,
    unit: entry.unit as UnitId,
    note: entry.note,
    state: entry.state as CartState,
    contributors: byEntry.get(entry.entryId) ?? [],
    addedAt: entry.createdAt.getTime(),
  }));
}
