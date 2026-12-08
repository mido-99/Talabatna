import type {
  AddOp,
  CartOp,
  CartState,
  CatalogAddOp,
  CatalogEditOp,
  CatalogHideOp,
  CatalogOp,
  CatalogRestoreOp,
  CategoryAddOp,
  CategoryEditOp,
  FinishTripOp,
  MemberId,
  OpStatus,
  RemoveOp,
  SetNoteOp,
  SetStateOp,
  SetUnitOp,
  SyncOp,
} from '../shared/ops';
import { cartStates, opStatuses, opsVersion } from '../shared/ops';
import type { Cart } from '../shared/reducer';
import { applyOp } from '../shared/reducer';
import type { UnitId } from '../shared/units';
import { units } from '../shared/units';
import { requestTimeout } from './api';
import {
  clearLocalData,
  db,
  getSetting,
  notifyLocalData,
  readCart,
  readSession,
  writeCart,
  writeCatalog,
  writeMembers,
  writePurchaseCounts,
  writeSetting,
  type CatalogRow,
  type ClientCart,
  type ClientCartEntry,
  type OutboxRow,
  type Session,
} from './db';

const pollInterval = 5_000;
const errorInterval = 30_000;

interface SnapshotMember {
  readonly id: string;
  readonly name: string;
}

interface SnapshotCategory {
  readonly slug: string;
  readonly name: string;
  readonly color: string;
  readonly sortOrder: number;
  readonly hidden: boolean;
}

interface SnapshotItem {
  readonly slug: string;
  readonly name: string;
  readonly emoji: string;
  readonly categorySlug: string;
  readonly defaultUnit: UnitId;
  readonly hidden: boolean;
}

interface Snapshot {
  readonly cart: readonly ClientCartEntry[];
  readonly members: readonly SnapshotMember[];
  readonly catalog: {
    readonly categories: readonly SnapshotCategory[];
    readonly items: readonly SnapshotItem[];
  };
  readonly purchaseCounts: readonly SnapshotPurchaseCount[];
}

interface SnapshotPurchaseCount {
  readonly item: string;
  readonly count: number;
}

interface SyncAck {
  readonly op_id: string;
  readonly status: OpStatus;
}

interface SyncResponse {
  readonly apiVersion: number;
  readonly version: number;
  readonly ops: readonly SyncAck[];
  readonly snapshot: Snapshot | null;
}

interface VersionInfo {
  readonly version: number;
  readonly apiVersion: number;
}

interface SyncBody {
  readonly v: number;
  readonly ops: readonly SyncOp[];
  readonly since?: number;
}

export interface SyncState {
  readonly offline: boolean;
  readonly updateRequired: boolean;
}

interface StartOptions {
  readonly onSignedOut?: () => void;
}

interface SyncClientOptions {
  readonly fetch?: typeof fetch;
}

export interface SyncClient {
  readonly getState: () => SyncState;
  readonly subscribe: (listener: () => void) => () => void;
  readonly syncNow: () => Promise<void>;
  readonly poll: () => Promise<void>;
  readonly start: (options?: StartOptions) => () => void;
  readonly signOut: () => Promise<void>;
}

type EnvelopeKeys = 'v' | 'op_id' | 'actor';

type OpEnvelope = Pick<CartOp, EnvelopeKeys>;

/**
 * A Cart op without the fields the sync client owns, and without `qtySteps`
 * for `set_unit`: a unit change always resets the entry to one step of the new
 * unit, so callers never choose that number.
 */
export type OpDraft =
  | Omit<AddOp, EnvelopeKeys>
  | Omit<SetStateOp, EnvelopeKeys>
  | Omit<SetNoteOp, EnvelopeKeys>
  | Omit<SetUnitOp, EnvelopeKeys | 'qtySteps'>
  | Omit<RemoveOp, EnvelopeKeys>
  | Omit<FinishTripOp, EnvelopeKeys>;

/**
 * Applies an op to the local Cart and queues it for the server in one Dexie
 * transaction, so the screen updates at once and a crash cannot separate the
 * visible change from the op that still has to be sent.
 */
export async function submitOp(draft: OpDraft): Promise<void> {
  if (draft.type === 'add' && !Number.isInteger(draft.deltaSteps)) {
    throw new Error('add deltaSteps must be an integer');
  }

  const session = await readSession();
  if (session === null) {
    throw new Error('cannot queue an op without a session');
  }

  const op = withEnvelope(draft, session.memberId);
  await db.transaction('rw', [db.cart, db.outbox, db.settings], async () => {
    // A 401 may have cleared this phone while the tap was queued; write nothing.
    if ((await getSetting('token')) === undefined) {
      return;
    }
    const current = await readCart();
    await writeCart(applyCartOp(current, op, Date.now()));
    await db.outbox.add({ opId: op.op_id, status: 'pending', op, queuedAt: Date.now() });
  });
  notifyLocalData();
}

/** A Catalog op draft without the fields the sync client owns. */
export type CatalogOpDraft =
  | Omit<CatalogAddOp, EnvelopeKeys>
  | Omit<CatalogEditOp, EnvelopeKeys>
  | Omit<CatalogHideOp, EnvelopeKeys>
  | Omit<CatalogRestoreOp, EnvelopeKeys>
  | Omit<CategoryAddOp, EnvelopeKeys>
  | Omit<CategoryEditOp, EnvelopeKeys>;

/**
 * Queues one Catalog op.
 * The server owns the resulting rows (it assigns new slugs and bumps the version), so nothing is written locally.
 * The change appears when the next snapshot merges.
 */
export async function submitCatalogOp(draft: CatalogOpDraft): Promise<void> {
  const session = await readSession();
  if (session === null) {
    throw new Error('cannot queue an op without a session');
  }

  const envelope: Pick<CatalogOp, EnvelopeKeys> = {
    v: opsVersion,
    op_id: crypto.randomUUID(),
    actor: session.memberId,
  };
  const op: CatalogOp = { ...draft, ...envelope };

  await db.transaction('rw', [db.outbox, db.settings], async () => {
    if ((await getSetting('token')) === undefined) {
      return;
    }
    await db.outbox.add({ opId: op.op_id, status: 'pending', op, queuedAt: Date.now() });
  });
}

function withEnvelope(draft: OpDraft, memberId: MemberId): CartOp {
  const envelope: OpEnvelope = {
    v: opsVersion,
    op_id: crypto.randomUUID(),
    actor: memberId,
  };
  return draft.type === 'set_unit'
    ? { ...draft, ...envelope, qtySteps: 1 }
    : { ...draft, ...envelope };
}

export function createSyncClient(options: SyncClientOptions = {}): SyncClient {
  const fetchImpl: typeof fetch = options.fetch ?? ((input, init) => globalThis.fetch(input, init));
  let state: SyncState = { offline: false, updateRequired: false };
  const listeners = new Set<() => void>();
  let syncInFlight: Promise<void> | null = null;
  let pollInFlight: Promise<void> | null = null;
  let onSignedOut: (() => void) | undefined;

  function setState(patch: Partial<SyncState>): void {
    const next = { ...state, ...patch };
    if (next.offline === state.offline && next.updateRequired === state.updateRequired) {
      return;
    }
    state = next;
    for (const listener of listeners) {
      listener();
    }
  }

  function subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  function syncNow(): Promise<void> {
    if (syncInFlight !== null) {
      return syncInFlight;
    }
    syncInFlight = performSync().finally(() => {
      syncInFlight = null;
    });
    return syncInFlight;
  }

  function poll(): Promise<void> {
    if (pollInFlight !== null) {
      return pollInFlight;
    }
    pollInFlight = performPoll().finally(() => {
      pollInFlight = null;
    });
    return pollInFlight;
  }

  async function performSync(): Promise<void> {
    const session = await readSession();
    if (session === null) {
      return;
    }

    const since = await getSetting('version');
    const queued = await db.outbox.orderBy('seq').toArray();
    await markSentInflight(queued);

    try {
      await acceptSyncResponse(await postSync(session, queued, since), session.token);
    } catch {
      // A dropped connection, timeout or malformed response is the offline
      // path: the outbox stays and is retried, and no local data is touched.
      await markAllPending();
      setState({ offline: true });
    }
  }

  function postSync(
    session: Session,
    queued: readonly OutboxRow[],
    since: number | undefined,
  ): Promise<Response> {
    return fetchImpl('/api/sync', {
      method: 'POST',
      headers: { ...authorizationHeader(session.token), 'content-type': 'application/json' },
      body: JSON.stringify(
        buildSyncBody(
          queued.map((row) => row.op),
          since,
        ),
      ),
      signal: AbortSignal.timeout(requestTimeout),
    });
  }

  async function acceptSyncResponse(response: Response, sentToken: string): Promise<void> {
    if (response.status === 401) {
      await signOut();
      return;
    }
    if (response.status === 426) {
      await requireUpdate();
      return;
    }
    if (!response.ok) {
      throw new Error(`sync failed with ${response.status}`);
    }

    const body = parseSyncResponse(await response.json());
    if (body.apiVersion !== opsVersion) {
      await requireUpdate();
      return;
    }

    await mergeResponse(body, sentToken);
    setState({ offline: false });
  }

  async function performPoll(): Promise<void> {
    const session = await readSession();
    if (session === null) {
      return;
    }

    try {
      const response = await fetchImpl('/api/version', {
        headers: authorizationHeader(session.token),
        signal: AbortSignal.timeout(requestTimeout),
      });
      await acceptVersionResponse(response);
    } catch {
      setState({ offline: true });
    }
  }

  async function acceptVersionResponse(response: Response): Promise<void> {
    if (response.status === 401) {
      await signOut();
      return;
    }
    if (!response.ok) {
      setState({ offline: true });
      return;
    }

    const info = parseVersionInfo(await response.json());
    if (info.apiVersion !== opsVersion) {
      setState({ offline: false, updateRequired: true });
      return;
    }

    if (await snapshotNeeded(info.version)) {
      await syncNow();
      return;
    }
    setState({ offline: false });
  }

  async function snapshotNeeded(serverVersion: number): Promise<boolean> {
    const baseline = await getSetting('version');
    if (baseline !== serverVersion) {
      return true;
    }
    return (await db.outbox.count()) > 0;
  }

  async function requireUpdate(): Promise<void> {
    await markAllPending();
    setState({ offline: false, updateRequired: true });
  }

  async function signOut(): Promise<void> {
    await clearLocalData();
    setState({ offline: false, updateRequired: false });
    onSignedOut?.();
  }

  function start(startOptions: StartOptions = {}): () => void {
    onSignedOut = startOptions.onSignedOut;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    function schedule(delay: number): void {
      clearTimeout(timer);
      timer = setTimeout(() => {
        void tick();
      }, delay);
    }

    async function tick(): Promise<void> {
      if (stopped || document.visibilityState !== 'visible') {
        return;
      }
      await poll();
      if (stopped || document.visibilityState !== 'visible' || state.updateRequired) {
        return;
      }
      schedule(state.offline ? errorInterval : pollInterval);
    }

    function handleVisibility(): void {
      clearTimeout(timer);
      if (document.visibilityState === 'visible') {
        void tick();
      }
    }

    function handleOnline(): void {
      if (document.visibilityState === 'visible') {
        clearTimeout(timer);
        void tick();
      }
    }

    function handleOffline(): void {
      setState({ offline: true });
    }

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    void tick();

    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }

  return { getState: () => state, subscribe, syncNow, poll, start, signOut };
}

async function markSentInflight(rows: readonly OutboxRow[]): Promise<void> {
  await Promise.all(rows.map((row) => db.outbox.update(row.seq, { status: 'inflight' })));
}

async function markAllPending(): Promise<void> {
  await db.outbox.toCollection().modify({ status: 'pending' });
}

function buildSyncBody(ops: readonly SyncOp[], since: number | undefined): SyncBody {
  return { v: opsVersion, ops, ...(since === undefined ? {} : { since }) };
}

function authorizationHeader(token: string): Record<string, string> {
  return { authorization: `Bearer ${token}` };
}

/**
 * Replaces the server-owned tables with the snapshot, replays every op the
 * server has not acked on top of it, drops the acked ops and leaves per-phone
 * settings alone. All of it commits as one Dexie transaction, so the Cart never
 * shows a snapshot without the edits still queued on this phone. A response
 * that lands after this phone signed out (token gone or replaced) writes
 * nothing, so a revoked device cannot be repopulated by its last request.
 */
async function mergeResponse(body: SyncResponse, sentToken: string): Promise<void> {
  const ackedIds = new Set(body.ops.map((ack) => ack.op_id));

  await db.transaction(
    'rw',
    [db.cart, db.members, db.catalogOverrides, db.outbox, db.settings, db.purchaseCounts],
    async () => {
      if ((await getSetting('token')) !== sentToken) {
        return;
      }

      const outbox = await db.outbox.orderBy('seq').toArray();
      const remaining = outbox.filter((row) => !ackedIds.has(row.opId));

      if (body.snapshot !== null) {
        await writeServerTables(body.snapshot, remaining);
      }
      await settleOutbox(outbox, ackedIds);
      await writeSetting('version', body.version);
    },
  );
  notifyLocalData();
}

async function writeServerTables(
  snapshot: Snapshot,
  remaining: readonly OutboxRow[],
): Promise<void> {
  const next = cartWithOutbox(snapshot, remaining);
  await writeCart(next);
  await writeMembers(snapshot.members.map(({ id, name }) => ({ id, name })));
  await writeCatalog(catalogRows(snapshot));
  await writePurchaseCounts(snapshot.purchaseCounts.map(({ item, count }) => ({ item, count })));
}

async function settleOutbox(
  outbox: readonly OutboxRow[],
  ackedIds: ReadonlySet<string>,
): Promise<void> {
  const ackedSeqs = outbox.filter((row) => ackedIds.has(row.opId)).map((row) => row.seq);
  if (ackedSeqs.length > 0) {
    await db.outbox.bulkDelete(ackedSeqs);
  }
  await markAllPending();
}

function cartWithOutbox(snapshot: Snapshot, outbox: readonly OutboxRow[]): ClientCart {
  let cart: ClientCart = new Map(
    snapshot.cart.map((entry) => [entry.item, { ...entry, contributors: [...entry.contributors] }]),
  );
  for (const row of outbox) {
    if (isCartOp(row.op)) {
      // A new entry that only exists in the outbox keeps the time it was
      // queued; an entry already in the snapshot keeps the server's time.
      cart = applyCartOp(cart, row.op, row.queuedAt);
    }
  }
  return cart;
}

function applyCartOp(cart: ClientCart, op: CartOp, now: number): ClientCart {
  return withAddedTimes(cart, applyOp(cart, op).cart, now);
}

/**
 * The shared reducer only owns Cart fields, so a newly created entry comes back
 * without `addedAt`. Existing entries keep the server's value; a brand-new
 * optimistic entry uses local time until the next snapshot replaces it.
 */
function withAddedTimes(previous: ClientCart, next: Cart, now: number): ClientCart {
  const timed = new Map<string, ClientCartEntry>();
  for (const [item, entry] of next) {
    timed.set(item, { ...entry, addedAt: previous.get(item)?.addedAt ?? now });
  }
  return timed;
}

const cartOpTypes = ['add', 'set_state', 'set_note', 'set_unit', 'remove', 'finish_trip'] as const;

function isCartOp(op: SyncOp): op is CartOp {
  return (cartOpTypes as readonly string[]).includes(op.type);
}

function catalogRows(snapshot: Snapshot): CatalogRow[] {
  return [
    ...snapshot.catalog.categories.map((category) => ({
      id: `category:${category.slug}`,
      kind: 'category' as const,
      ...category,
    })),
    ...snapshot.catalog.items.map((item) => ({
      id: `item:${item.slug}`,
      kind: 'item' as const,
      ...item,
    })),
  ];
}

class InvalidResponseError extends Error {
  constructor() {
    super('invalid sync response');
    this.name = 'InvalidResponseError';
  }
}

function parseSyncResponse(raw: unknown): SyncResponse {
  const body = requireRecord(raw);
  const { apiVersion, version, ops, snapshot } = body;

  if (!isInteger(apiVersion) || !isInteger(version) || !Array.isArray(ops)) {
    throw new InvalidResponseError();
  }

  return {
    apiVersion,
    version,
    ops: ops.map(parseAck),
    snapshot: snapshot === null ? null : parseSnapshot(snapshot),
  };
}

function parseAck(raw: unknown): SyncAck {
  const ack = requireRecord(raw);
  if (typeof ack.op_id !== 'string' || !isOpStatus(ack.status)) {
    throw new InvalidResponseError();
  }
  return { op_id: ack.op_id, status: ack.status };
}

function parseSnapshot(raw: unknown): Snapshot {
  const snapshot = requireRecord(raw);
  const catalog = requireRecord(snapshot.catalog);

  if (
    !Array.isArray(snapshot.cart) ||
    !Array.isArray(snapshot.members) ||
    !Array.isArray(catalog.categories) ||
    !Array.isArray(catalog.items) ||
    !Array.isArray(snapshot.purchaseCounts)
  ) {
    throw new InvalidResponseError();
  }

  return {
    cart: snapshot.cart.map(parseEntry),
    members: snapshot.members.map(parseMember),
    catalog: {
      categories: catalog.categories.map(parseCategory),
      items: catalog.items.map(parseItem),
    },
    purchaseCounts: snapshot.purchaseCounts.map(parsePurchaseCount),
  };
}

function parsePurchaseCount(raw: unknown): SnapshotPurchaseCount {
  const row = requireRecord(raw);
  if (typeof row.item !== 'string' || !isInteger(row.count)) {
    throw new InvalidResponseError();
  }
  return { item: row.item, count: row.count };
}

function parseEntry(raw: unknown): ClientCartEntry {
  const entry = requireRecord(raw);
  if (
    typeof entry.item !== 'string' ||
    !isInteger(entry.qtySteps) ||
    !isUnit(entry.unit) ||
    typeof entry.note !== 'string' ||
    !isCartState(entry.state) ||
    !isStringArray(entry.contributors) ||
    !isInteger(entry.addedAt)
  ) {
    throw new InvalidResponseError();
  }

  return {
    item: entry.item,
    qtySteps: entry.qtySteps,
    unit: entry.unit,
    note: entry.note,
    state: entry.state,
    contributors: entry.contributors,
    addedAt: entry.addedAt,
  };
}

function parseMember(raw: unknown): SnapshotMember {
  const member = requireRecord(raw);
  if (typeof member.id !== 'string' || typeof member.name !== 'string') {
    throw new InvalidResponseError();
  }
  return { id: member.id, name: member.name };
}

function parseCategory(raw: unknown): SnapshotCategory {
  const category = requireRecord(raw);
  if (
    typeof category.slug !== 'string' ||
    typeof category.name !== 'string' ||
    typeof category.color !== 'string' ||
    !isInteger(category.sortOrder) ||
    typeof category.hidden !== 'boolean'
  ) {
    throw new InvalidResponseError();
  }
  return {
    slug: category.slug,
    name: category.name,
    color: category.color,
    sortOrder: category.sortOrder,
    hidden: category.hidden,
  };
}

function parseItem(raw: unknown): SnapshotItem {
  const item = requireRecord(raw);
  if (
    typeof item.slug !== 'string' ||
    typeof item.name !== 'string' ||
    typeof item.emoji !== 'string' ||
    typeof item.categorySlug !== 'string' ||
    !isUnit(item.defaultUnit) ||
    typeof item.hidden !== 'boolean'
  ) {
    throw new InvalidResponseError();
  }
  return {
    slug: item.slug,
    name: item.name,
    emoji: item.emoji,
    categorySlug: item.categorySlug,
    defaultUnit: item.defaultUnit,
    hidden: item.hidden,
  };
}

function parseVersionInfo(raw: unknown): VersionInfo {
  const info = requireRecord(raw);
  if (!isInteger(info.version) || !isInteger(info.apiVersion)) {
    throw new InvalidResponseError();
  }
  return { version: info.version, apiVersion: info.apiVersion };
}

function requireRecord(raw: unknown): Record<string, unknown> {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new InvalidResponseError();
  }
  return raw as Record<string, unknown>;
}

function isInteger(raw: unknown): raw is number {
  return typeof raw === 'number' && Number.isInteger(raw);
}

function isStringArray(raw: unknown): raw is string[] {
  return Array.isArray(raw) && raw.every((entry) => typeof entry === 'string');
}

function isUnit(candidate: unknown): candidate is UnitId {
  return units.some((unit) => unit.id === candidate);
}

function isCartState(candidate: unknown): candidate is CartState {
  return cartStates.some((state) => state === candidate);
}

function isOpStatus(candidate: unknown): candidate is OpStatus {
  return opStatuses.some((status) => status === candidate);
}
