import Dexie, { type EntityTable } from 'dexie';
import type { CartState, SyncOp } from '../shared/ops';
import type { CartEntry } from '../shared/reducer';
import type { UnitId } from '../shared/units';
import {
  encodeSwipeActions,
  parseSwipeActions,
  type SwipeAction,
  type SwipeActions,
  type SwipeSide,
} from './swipeActions';

export type Theme = 'system' | 'light' | 'dark';

export type SwipeMapping = 'default' | 'flipped';

export type CartSort = 'category' | 'lastAdded' | 'firstAdded' | 'az';

/** A Cart entry plus the time the server says it was added. */
export interface ClientCartEntry extends CartEntry {
  readonly addedAt: number;
}

export type ClientCart = ReadonlyMap<string, ClientCartEntry>;

export interface CartRow {
  item: string;
  qtySteps: number;
  unit: UnitId;
  note: string;
  state: CartState;
  contributors: string[];
  addedAt: number;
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
  swipeActions: string;
  /** Read only when `swipeActions` is missing or unreadable; never rewritten. */
  swipeMapping?: SwipeMapping;
  cartSort: CartSort;
  familyLinkSecret: string;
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

// Kept so a phone already on version 3 can upgrade through the same history.
db.version(3).stores({
  cartTimes: 'item',
});

// Version 4 replaces the per-phone observation times with the server's added
// time, stored on each Cart row.
db.version(4)
  .stores({ cartTimes: null })
  .upgrade(async (transaction) => {
    const previousTimes = new Map(
      (
        await transaction.table<{ item: string; addedAt: number }, string>('cartTimes').toArray()
      ).map((row) => [row.item, row.addedAt]),
    );
    const now = Date.now();
    await transaction
      .table<CartRow, string>('cart')
      .toCollection()
      .modify((row) => {
        row.addedAt = previousTimes.get(row.item) ?? now;
      });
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
  value: NonNullable<Settings[K]>,
): Promise<void> {
  // NonNullable keeps the optional legacy key from accepting undefined; Dexie
  // rows store the concrete string or number the caller passed.
  await db.settings.put({ key, value: value as string | number });
}

/**
 * The two sides' swipe actions. The legacy `swipeMapping` row is only read, so
 * a phone that had default or flipped swipes keeps its behaviour.
 */
export async function readSwipeActions(): Promise<SwipeActions> {
  const [stored, legacy] = await db.settings.bulkGet(['swipeActions', 'swipeMapping']);
  const storedValue = typeof stored?.value === 'string' ? stored.value : undefined;
  return parseSwipeActions(storedValue, legacyMapping(legacy?.value));
}

export async function writeSwipeActions(actions: SwipeActions): Promise<void> {
  await db.settings.put({ key: 'swipeActions', value: encodeSwipeActions(actions) });
}

/** Changes one side against the stored value, so a quick second change keeps the first. */
export async function writeSwipeSide(side: SwipeSide, action: SwipeAction): Promise<void> {
  await db.transaction('rw', db.settings, async () => {
    const current = await readSwipeActions();
    await writeSwipeActions({ ...current, [side]: action });
  });
}

function legacyMapping(value: string | number | undefined): SwipeMapping | undefined {
  return value === 'default' || value === 'flipped' ? value : undefined;
}

export async function saveSession(session: Session, familyLinkSecret?: string): Promise<void> {
  await db.transaction('rw', db.settings, async () => {
    const rows: SettingRow[] = [
      { key: 'token', value: session.token },
      { key: 'memberId', value: session.memberId },
      { key: 'memberName', value: session.memberName },
    ];
    if (familyLinkSecret !== undefined) {
      rows.push({ key: 'familyLinkSecret', value: familyLinkSecret });
    }
    await db.settings.bulkPut(rows);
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

export async function readCart(): Promise<ClientCart> {
  const rows = await db.cart.toArray();
  return new Map(rows.map((row) => [row.item, entryFromRow(row)]));
}

export async function writeCart(cart: ClientCart): Promise<void> {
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
    [db.cart, db.members, db.catalogOverrides, db.outbox, db.settings, db.purchaseCounts],
    async () => {
      await Promise.all([
        db.cart.clear(),
        db.members.clear(),
        db.catalogOverrides.clear(),
        db.outbox.clear(),
        db.settings.clear(),
        db.purchaseCounts.clear(),
      ]);
    },
  );
  notifyLocalData();
}

function entryFromRow(row: CartRow): ClientCartEntry {
  return {
    item: row.item,
    qtySteps: row.qtySteps,
    unit: row.unit,
    note: row.note,
    state: row.state,
    contributors: row.contributors,
    addedAt: row.addedAt,
  };
}

function rowFromEntry(entry: ClientCartEntry): CartRow {
  return {
    item: entry.item,
    qtySteps: entry.qtySteps,
    unit: entry.unit,
    note: entry.note,
    state: entry.state,
    contributors: [...entry.contributors],
    addedAt: entry.addedAt,
  };
}

/** Deletes this phone's whole local database; the next start begins empty. */
export async function deleteLocalDatabase(): Promise<void> {
  db.close();
  await Dexie.delete('talabatna');
}
