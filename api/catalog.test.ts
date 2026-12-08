import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type {
  CatalogAddOp,
  CatalogEditOp,
  CatalogHideOp,
  CatalogRestoreOp,
  CategoryAddOp,
  CategoryEditOp,
  OpStatus,
} from '../shared/ops';
import { jsonRequest, setupTestDatabase, type TestDatabase } from './_test-helpers';

const suite = describe.skipIf(!process.env.TEST_DATABASE_URL);
const setupKey = 'test-setup-key';

interface MemberSession {
  readonly token: string;
  readonly member: { readonly id: string; readonly name: string };
}

interface SnapshotItem {
  readonly slug: string;
  readonly name: string;
  readonly emoji: string;
  readonly categorySlug: string;
  readonly defaultUnit: string;
  readonly hidden: boolean;
}

interface SnapshotCategory {
  readonly slug: string;
  readonly name: string;
  readonly color: string;
  readonly hidden: boolean;
}

interface SyncResponse {
  readonly version: number;
  readonly ops: { readonly op_id: string; readonly status: OpStatus }[];
  readonly snapshot: {
    readonly catalog: {
      readonly categories: readonly SnapshotCategory[];
      readonly items: readonly SnapshotItem[];
    };
  } | null;
}

suite('/api/sync catalog ops', () => {
  let database!: TestDatabase;
  let create!: typeof import('./create').POST;
  let join!: typeof import('./join').POST;
  let syncRequest!: typeof import('./sync').POST;
  let getVersion!: typeof import('./version').GET;
  let seedCatalog!: typeof import('./_seed').seedCatalog;
  let getDb!: typeof import('./_db').getDb;
  let member!: MemberSession;
  let opCounter = 0;

  function nextOpId(kind: string): string {
    opCounter += 1;
    return `${kind}-${opCounter}`;
  }

  function catalogAdd(name: string, emoji: string, category: string): CatalogAddOp {
    return {
      v: 2,
      op_id: nextOpId('catalog-add'),
      actor: member.member.id,
      type: 'catalog_add',
      name,
      emoji,
      category,
      unit: 'bag',
    };
  }

  function catalogEdit(item: string, unit: CatalogEditOp['unit']): CatalogEditOp {
    return {
      v: 2,
      op_id: nextOpId('catalog-edit'),
      actor: member.member.id,
      type: 'catalog_edit',
      item,
      name: 'طماطم بلدي',
      emoji: '🍅',
      category: 'vegetables',
      unit,
    };
  }

  function catalogHide(item: string): CatalogHideOp {
    return {
      v: 2,
      op_id: nextOpId('catalog-hide'),
      actor: member.member.id,
      type: 'catalog_hide',
      item,
    };
  }

  function catalogRestore(item: string): CatalogRestoreOp {
    return {
      v: 2,
      op_id: nextOpId('catalog-restore'),
      actor: member.member.id,
      type: 'catalog_restore',
      item,
    };
  }

  function categoryAdd(name: string, color: string): CategoryAddOp {
    return {
      v: 2,
      op_id: nextOpId('category-add'),
      actor: member.member.id,
      type: 'category_add',
      name,
      color,
    };
  }

  function categoryEdit(category: string, name: string, color: string): CategoryEditOp {
    return {
      v: 2,
      op_id: nextOpId('category-edit'),
      actor: member.member.id,
      type: 'category_edit',
      category,
      name,
      color,
    };
  }

  async function createFamily(): Promise<string> {
    const response = await create(jsonRequest('/api/create', 'POST', { setupKey }));
    expect(response.status).toBe(201);
    return ((await response.json()) as { link: string }).link;
  }

  async function joinMember(link: string): Promise<MemberSession> {
    const response = await join(jsonRequest('/api/join', 'POST', { name: 'أحمد', link }));
    expect(response.status).toBe(201);
    return (await response.json()) as MemberSession;
  }

  async function syncBody(ops: unknown[], since = 0): Promise<SyncResponse> {
    const response = await syncRequest(
      jsonRequest('/api/sync', 'POST', { v: 2, ops, since }, member.token),
    );
    expect(response.status).toBe(200);
    return (await response.json()) as SyncResponse;
  }

  async function currentItems(): Promise<readonly SnapshotItem[]> {
    return (await syncBody([])).snapshot?.catalog.items ?? [];
  }

  async function currentCategories(): Promise<readonly SnapshotCategory[]> {
    return (await syncBody([])).snapshot?.catalog.categories ?? [];
  }

  async function currentVersion(): Promise<number> {
    const response = await getVersion(jsonRequest('/api/version', 'GET', undefined, member.token));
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
    ({ seedCatalog } = await import('./_seed'));
    ({ getDb } = await import('./_db'));
  }, 60_000);

  afterAll(async () => {
    await database.teardown();
  });

  beforeEach(async () => {
    await database.truncate();
    const link = await createFamily();
    member = await joinMember(link);
    await seedCatalog(getDb());
  });

  it('hide survives reseed', async () => {
    const hidden = await syncBody([catalogHide('tomato')]);
    expect(hidden.ops[0]?.status).toBe('applied');

    let item = (await currentItems()).find((entry) => entry.slug === 'tomato');
    expect(item).toMatchObject({ hidden: true });

    await seedCatalog(getDb());

    item = (await currentItems()).find((entry) => entry.slug === 'tomato');
    expect(item).toMatchObject({ hidden: true });

    const restored = await syncBody([catalogRestore('tomato')]);
    expect(restored.ops[0]?.status).toBe('applied');
    item = (await currentItems()).find((entry) => entry.slug === 'tomato');
    expect(item).toBeUndefined();
  });

  it('catalog override bumps version', async () => {
    const before = await currentVersion();
    const op = catalogAdd('شيبسي', '🍟', 'grocery');

    const added = await syncBody([op]);
    expect(added.ops).toEqual([{ op_id: op.op_id, status: 'applied' }]);
    expect(added.version).toBe(before + 1);

    const item = (await currentItems()).find((entry) => entry.name === 'شيبسي');
    expect(item?.slug).toMatch(/^custom-item-/);
    expect(item).toMatchObject({
      name: 'شيبسي',
      emoji: '🍟',
      categorySlug: 'grocery',
      defaultUnit: 'bag',
      hidden: false,
    });

    const replayed = await syncBody([op]);
    expect(replayed.ops).toEqual([{ op_id: op.op_id, status: 'duplicate' }]);
    expect(replayed.version).toBe(before + 1);
  });

  it('edited seeded item travels in the snapshot and survives reseed', async () => {
    const before = await currentVersion();
    const edited = await syncBody([catalogEdit('tomato', 'bag')]);
    expect(edited.ops[0]?.status).toBe('applied');
    expect(edited.version).toBe(before + 1);

    let item = (await currentItems()).find((entry) => entry.slug === 'tomato');
    expect(item).toMatchObject({
      name: 'طماطم بلدي',
      emoji: '🍅',
      categorySlug: 'vegetables',
      defaultUnit: 'bag',
    });

    await seedCatalog(getDb());

    item = (await currentItems()).find((entry) => entry.slug === 'tomato');
    expect(item).toMatchObject({ name: 'طماطم بلدي', defaultUnit: 'bag' });
  });

  it('a new item can arrive already in the Cart', async () => {
    const response = await syncBody([{ ...catalogAdd('قشطة', '🥛', 'dairy-eggs'), qtySteps: 3 }]);
    expect(response.ops[0]?.status).toBe('applied');

    const snapshot = (await syncBody([])).snapshot as unknown as {
      catalog: { items: readonly SnapshotItem[] };
      cart: readonly { item: string; qtySteps: number; unit: string }[];
    };
    const created = snapshot.catalog.items.find((item) => item.name === 'قشطة');
    expect(created).toBeDefined();
    expect(snapshot.cart.find((entry) => entry.item === created?.slug)).toMatchObject({
      qtySteps: 3,
      unit: 'bag',
    });
  });

  it('a new item with a bad quantity is dropped', async () => {
    const response = await syncBody([{ ...catalogAdd('قشطة', '🥛', 'dairy-eggs'), qtySteps: 0 }]);
    expect(response.ops[0]?.status).toBe('dropped');
    expect((await currentItems()).some((item) => item.name === 'قشطة')).toBe(false);
  });

  it('category ops create and edit categories', async () => {
    const added = await syncBody([categoryAdd('حلويات', '#ff8800')]);
    expect(added.ops[0]?.status).toBe('applied');
    const custom = (await currentCategories()).find((entry) => entry.name === 'حلويات');
    expect(custom?.slug).toMatch(/^custom-category-/);
    expect(custom?.color).toBe('#ff8800');

    const edited = await syncBody([categoryEdit('other', 'منوعة', '#123456')]);
    expect(edited.ops[0]?.status).toBe('applied');
    let seeded = (await currentCategories()).find((entry) => entry.slug === 'other');
    expect(seeded).toMatchObject({ name: 'منوعة', color: '#123456' });

    await seedCatalog(getDb());

    seeded = (await currentCategories()).find((entry) => entry.slug === 'other');
    expect(seeded).toMatchObject({ name: 'منوعة', color: '#123456' });
  });
});
