import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  integer,
  jsonb,
  pgSchema,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

// Production uses talabatna; the API test helper points this at talabatna_test.
const schemaName = process.env.TALABATNA_DB_SCHEMA ?? 'talabatna';

const talabatna = pgSchema(schemaName);

const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();

export const family = talabatna.table(
  'family',
  {
    id: integer('id').primaryKey(),
    createdAt: createdAt(),
  },
  (table) => [check('family_singleton', sql`${table.id} = 1`)],
);

export const member = talabatna.table(
  'member',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    familyId: integer('family_id')
      .notNull()
      .references(() => family.id),
    name: text('name').notNull(),
    tokenHash: text('token_hash').notNull(),
    createdAt: createdAt(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('member_token_hash_unique').on(table.tokenHash),
    check('member_name_not_empty', sql`length(trim(${table.name})) > 0`),
  ],
);

export const familyLink = talabatna.table(
  'family_link',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    familyId: integer('family_id')
      .notNull()
      .references(() => family.id),
    secretHash: text('secret_hash').notNull(),
    active: boolean('active').notNull().default(true),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex('family_link_secret_hash_unique').on(table.secretHash),
    uniqueIndex('family_link_one_active')
      .on(table.familyId)
      .where(sql`${table.active}`),
  ],
);

export const category = talabatna.table(
  'category',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    slug: text('slug').notNull(),
    name: text('name').notNull(),
    color: text('color').notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
    hidden: boolean('hidden').notNull().default(false),
    // Seeded rows ship in the bundled catalog asset; only custom rows and
    // rows the Family changed (hidden or edited) travel in the sync snapshot.
    seeded: boolean('seeded').notNull().default(false),
    overridden: boolean('overridden').notNull().default(false),
    createdAt: createdAt(),
  },
  (table) => [uniqueIndex('category_slug_unique').on(table.slug)],
);

export const catalogItem = talabatna.table(
  'catalog_item',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    slug: text('slug').notNull(),
    name: text('name').notNull(),
    emoji: text('emoji').notNull(),
    categoryId: uuid('category_id')
      .notNull()
      .references(() => category.id),
    defaultUnit: text('default_unit').notNull(),
    hidden: boolean('hidden').notNull().default(false),
    seeded: boolean('seeded').notNull().default(false),
    overridden: boolean('overridden').notNull().default(false),
    createdAt: createdAt(),
  },
  (table) => [uniqueIndex('catalog_item_slug_unique').on(table.slug)],
);

export const cartEntry = talabatna.table(
  'cart_entry',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    itemId: uuid('item_id')
      .notNull()
      .references(() => catalogItem.id),
    qtySteps: integer('qty_steps').notNull(),
    unit: text('unit').notNull(),
    note: text('note').notNull().default(''),
    state: text('state').notNull().default('needed'),
    createdAt: createdAt(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('cart_entry_item_unique').on(table.itemId),
    check('cart_entry_qty_non_negative', sql`${table.qtySteps} >= 0`),
    check('cart_entry_state', sql`${table.state} in ('needed', 'bought', 'later')`),
  ],
);

export const cartEntryContributor = talabatna.table(
  'cart_entry_contributor',
  {
    entryId: uuid('entry_id')
      .notNull()
      .references(() => cartEntry.id, { onDelete: 'cascade' }),
    memberId: uuid('member_id')
      .notNull()
      .references(() => member.id),
    firstAddedAt: timestamp('first_added_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.entryId, table.memberId] })],
);

export const opLog = talabatna.table('op_log', {
  opId: text('op_id').primaryKey(),
  memberId: uuid('member_id')
    .notNull()
    .references(() => member.id),
  appliedAt: timestamp('applied_at', { withTimezone: true }).notNull().defaultNow(),
});

export const purchaseCount = talabatna.table('purchase_counts', {
  itemId: uuid('item_id')
    .primaryKey()
    .references(() => catalogItem.id, { onDelete: 'cascade' }),
  count: integer('count').notNull().default(0),
  lastAt: timestamp('last_at', { withTimezone: true }).notNull().defaultNow(),
});

export const pushSubscription = talabatna.table(
  'push_subscription',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    memberId: uuid('member_id')
      .notNull()
      .references(() => member.id, { onDelete: 'cascade' }),
    endpoint: text('endpoint').notNull(),
    p256dh: text('p256dh').notNull(),
    auth: text('auth').notNull(),
    createdAt: createdAt(),
  },
  (table) => [uniqueIndex('push_subscription_endpoint_unique').on(table.endpoint)],
);

export const pushBatch = talabatna.table(
  'push_batch',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    kind: text('kind').notNull(),
    actorId: uuid('actor_id')
      .notNull()
      .references(() => member.id),
    payload: jsonb('payload').notNull().default({}),
    dueAt: timestamp('due_at', { withTimezone: true }).notNull().defaultNow(),
    claimedAt: timestamp('claimed_at', { withTimezone: true }),
    sentAt: timestamp('sent_at', { withTimezone: true }),
    failCount: integer('fail_count').notNull().default(0),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex('push_batch_one_open')
      .on(table.actorId, table.kind)
      .where(sql`${table.sentAt} is null and ${table.claimedAt} is null`),
  ],
);

export const meta = talabatna.table(
  'meta',
  {
    id: integer('id').primaryKey(),
    version: integer('version').notNull().default(0),
  },
  (table) => [check('meta_singleton', sql`${table.id} = 1`)],
);
