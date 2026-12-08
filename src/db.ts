import Dexie, { type EntityTable } from 'dexie';
import type { CartState, SyncOp } from '../shared/ops';
import type { Cart, CartEntry } from '../shared/reducer';
import type { UnitId } from '../shared/units';

export type Theme = 'system' | 'light' | 'dark';

export type SwipeMapping = 'default' | 'flipped';

export type CartSort = 'category' | 'lastAdded' | 'firstAdded' | 'az';

export interface CartRow {
  item: string;
  qtySteps: number;
  unit: UnitId;
  note: string;
  state: CartState;
  contributors: string[];
}

export interface MemberRow {
  id: string;
  name: string;
}

export interface CatalogCategoryRow {
  id: string;
  kind: 'category';
  slug: string;
  name: string;
  color: string;
  sortOrder: number;
  hidden: boolean;
}

export interface CatalogItemRow {
  id: string;
  kind: 'item';
  slug: string;
  name: string;
  emoji: string;
  categorySlug: string;
  defaultUnit: UnitId;
  hidden: boolean;
}

export type CatalogRow = CatalogCategoryRow | CatalogItemRow;

export type OutboxStatus = 'pending' | 'inflight';

export interface OutboxRow {
  seq: number;
  opId: string;
  status: OutboxStatus;
  op: SyncOp;
  queuedAt: number;
}

export interface Settings {
  token: string;
  memberId: string;
  memberName: string;
  theme: Theme;
  version: number;
  swipeMapping: SwipeMapping;
  cartSort: CartSort;
}

export interface SettingRow {
  key: keyof Settings;
  value: string | number;
}

export interface PurchaseCountRow {
  item: string;
  count: number;
  /** Position in the server's ranking (count, then most recent), 0 first. */
  rank: number;
}

/**
 * When this phone first saw a Cart entry. The server snapshot carries no
 * entry timestamp, so the added-at sorts can only be phone-relative.
 */
export interface CartTimeRow {
  item: string;
  addedAt: number;
}

export interface Session {
  readonly token: string;
  readonly memberId: string;
  readonly memberName: string;
}

const db = new Dexie('talabatna') as Dexie & {
  cart: EntityTable<CartRow, 'item'>;
  members: EntityTable<MemberRow, 'id'>;
  catalogOverrides: EntityTable<CatalogRow, 'id', CatalogRow>;
  outbox: EntityTable<OutboxRow, 'seq'>;
  settings: EntityTable<SettingRow, 'key'>;
  purchaseCounts: EntityTable<PurchaseCountRow, 'item'>;
  cartTimes: EntityTable<CartTimeRow, 'item'>;
};

db.version(1).stores({
  cart: 'item',
  members: 'id',
  catalogOverrides: 'id, kind',
  outbox: '++seq, status',
  settings: 'key',
});

// Additive: version 1 keeps its rows, only the new frequent table is declared.
db.version(2).stores({
  purchaseCounts: 'item',
});

db.version(3).stores({
  cartTimes: 'item',
});

export { db };

const localDataListeners = new Set<() => void>();

/**
 * Notifies mounted screens after a local write or snapshot replaced
 * server-owned rows, so the Add page can re-read the Cart, the Catalog and the
 * frequent counts.
 */
export function subscribeLocalData(listener: () => void): () => void {
  localDataListeners.add(listener);
  return () => {
    localDataListeners.delete(listener);
  };
}

/** Runs after a write transaction committed, never from inside one. */
export function notifyLocalData(): void {
  for (const listener of localDataListeners) {
    listener();
  }
}

export async function getSetting<K extends keyof Settings>(
  key: K,
): Promise<Settings[K] | undefined> {
  const row = await db.settings.get(key);
  // Rows are only written by writeSetting and saveSession, both typed per key.
  return row?.value as Settings[K] | undefined;
}

export async function writeSetting<K extends keyof Settings>(
  key: K,
  value: Settings[K],
): Promise<void> {
  await db.settings.put({ key, value });
}

export async function saveSession(session: Session): Promise<void> {
  await db.transaction('rw', db.settings, async () => {
    await db.settings.bulkPut([
      { key: 'token', value: session.token },
      { key: 'memberId', value: session.memberId },
      { key: 'memberName', value: session.memberName },
    ]);
  });
}

export async function readSession(): Promise<Session | null> {
  const [token, memberId, memberName] = await db.settings.bulkGet([
    'token',
    'memberId',
    'memberName',
  ]);

  if (
    typeof token?.value !== 'string' ||
    typeof memberId?.value !== 'string' ||
    typeof memberName?.value !== 'string'
  ) {
    return null;
  }
  return { token: token.value, memberId: memberId.value, memberName: memberName.value };
}

export async function readCart(): Promise<Cart> {
  const rows = await db.cart.toArray();
  return new Map(rows.map((row) => [row.item, entryFromRow(row)]));
}

export async function writeCart(cart: Cart): Promise<void> {
  await db.cart.clear();
  const rows = [...cart.values()].map(rowFromEntry);
  if (rows.length > 0) {
    await db.cart.bulkPut(rows);
  }
}

export async function writePurchaseCounts(
  rows: readonly Pick<PurchaseCountRow, 'item' | 'count'>[],
): Promise<void> {
  await db.purchaseCounts.clear();
  if (rows.length > 0) {
    await db.purchaseCounts.bulkPut(rows.map(({ item, count }, rank) => ({ item, count, rank })));
  }
}

export async function readCartTimes(): Promise<ReadonlyMap<string, number>> {
  const rows = await db.cartTimes.toArray();
  return new Map(rows.map((row) => [row.item, row.addedAt]));
}

export async function recordCartTimes(previous: Cart, next: Cart): Promise<void> {
  const now = Date.now();
  const fresh = [...next.keys()]
    .filter((item) => !previous.has(item))
    .map((item, index) => ({ item, addedAt: now + index }));
  if (fresh.length > 0) {
    await db.cartTimes.bulkPut(fresh);
  }

  const stale = (await db.cartTimes.toArray())
    .map((row) => row.item)
    .filter((item) => !next.has(item));
  if (stale.length > 0) {
    await db.cartTimes.bulkDelete(stale);
  }
}

export async function writeMembers(members: readonly MemberRow[]): Promise<void> {
  await db.members.clear();
  await db.members.bulkPut([...members]);
}

export async function writeCatalog(rows: readonly CatalogRow[]): Promise<void> {
  await db.catalogOverrides.clear();
  await db.catalogOverrides.bulkPut([...rows]);
}

export async function clearLocalData(): Promise<void> {
  await db.transaction(
    'rw',
    [
      db.cart,
      db.members,
      db.catalogOverrides,
      db.outbox,
      db.settings,
      db.purchaseCounts,
      db.cartTimes,
    ],
    async () => {
      await Promise.all([
        db.cart.clear(),
        db.members.clear(),
        db.catalogOverrides.clear(),
        db.outbox.clear(),
        db.settings.clear(),
        db.purchaseCounts.clear(),
        db.cartTimes.clear(),
      ]);
    },
  );
  notifyLocalData();
}

function entryFromRow(row: CartRow): CartEntry {
  return {
    item: row.item,
    qtySteps: row.qtySteps,
    unit: row.unit,
    note: row.note,
    state: row.state,
    contributors: row.contributors,
  };
}

function rowFromEntry(entry: CartEntry): CartRow {
  return {
    item: entry.item,
    qtySteps: entry.qtySteps,
    unit: entry.unit,
    note: entry.note,
    state: entry.state,
    contributors: [...entry.contributors],
  };
}
