import { catalogSeed } from '../shared/catalog.js';
import type { Database, Transaction } from './_db.js';
import { catalogItem, category } from './_schema.js';

/**
 * Writes the bundled Catalog into an empty database and re-applies it safely:
 * rows are upserted by slug and only `seeded` is touched on conflict, so a
 * re-run never resets a hidden item or an edited name, emoji, Unit or
 * Category. Custom rows have slugs that cannot collide with the seed.
 */
export async function seedCatalog(database: Database): Promise<void> {
  await database.transaction(async (transaction) => {
    await upsertCategories(transaction);
    await upsertItems(transaction);
  });
}

async function upsertCategories(transaction: Transaction): Promise<void> {
  for (const entry of catalogSeed.categories) {
    await transaction
      .insert(category)
      .values({
        slug: entry.slug,
        name: entry.name,
        color: entry.color,
        sortOrder: entry.sortOrder,
        seeded: true,
      })
      .onConflictDoUpdate({ target: category.slug, set: { seeded: true } });
  }
}

async function upsertItems(transaction: Transaction): Promise<void> {
  const categoryIds = await readCategoryIds(transaction);

  for (const entry of catalogSeed.items) {
    const categoryId = categoryIds.get(entry.category);
    if (categoryId === undefined) {
      throw new Error(`Seed item "${entry.slug}" references missing category "${entry.category}"`);
    }

    await transaction
      .insert(catalogItem)
      .values({
        slug: entry.slug,
        name: entry.name,
        emoji: entry.emoji,
        categoryId,
        defaultUnit: entry.unit,
        seeded: true,
      })
      .onConflictDoUpdate({ target: catalogItem.slug, set: { seeded: true } });
  }
}

async function readCategoryIds(transaction: Transaction): Promise<Map<string, string>> {
  const rows = await transaction.select({ id: category.id, slug: category.slug }).from(category);
  return new Map(rows.map((row) => [row.slug, row.id]));
}
