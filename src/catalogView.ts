import { catalogSeed, type CatalogSeed } from '../shared/catalog';
import type { UnitId } from '../shared/units';
import type { CatalogRow } from './db';

export interface CategoryView {
  readonly slug: string;
  readonly name: string;
  readonly color: string;
  readonly sortOrder: number;
  readonly hidden: boolean;
}

export interface ItemView {
  readonly slug: string;
  readonly name: string;
  readonly emoji: string;
  readonly aliases: readonly string[];
  readonly categorySlug: string;
  readonly defaultUnit: UnitId;
  readonly hidden: boolean;
}

export interface CatalogView {
  readonly categories: readonly CategoryView[];
  readonly items: ReadonlyMap<string, ItemView>;
}

/**
 * Merges the bundled seed with the phone's catalog override rows by slug, per
 * the `readSnapshot` contract: a seed row absent from the overrides is
 * pristine, a present row overlays its fields, and custom rows exist only in
 * the overrides.
 */
export function buildCatalogView(
  rows: readonly CatalogRow[],
  seed: CatalogSeed = catalogSeed,
): CatalogView {
  const categories = new Map<string, CategoryView>(
    seed.categories.map((category) => [category.slug, { ...category, hidden: false }]),
  );
  const items = new Map<string, ItemView>(
    seed.items.map((item) => [
      item.slug,
      {
        slug: item.slug,
        name: item.name,
        emoji: item.emoji,
        aliases: item.aliases,
        categorySlug: item.category,
        defaultUnit: item.unit,
        hidden: false,
      },
    ]),
  );

  for (const row of rows) {
    if (row.kind === 'category') {
      // No Category hiding: no op sets category.hidden and createCatalogView ignores it (ticket 09 decision).
      categories.set(row.slug, {
        slug: row.slug,
        name: row.name,
        color: row.color,
        sortOrder: row.sortOrder,
        hidden: row.hidden,
      });
    } else {
      items.set(row.slug, {
        slug: row.slug,
        name: row.name,
        emoji: row.emoji,
        // Overrides carry no aliases; keep the bundled ones for a seeded slug.
        aliases: items.get(row.slug)?.aliases ?? [],
        categorySlug: row.categorySlug,
        defaultUnit: row.defaultUnit,
        hidden: row.hidden,
      });
    }
  }

  return {
    categories: [...categories.values()].sort(compareCategories),
    items,
  };
}

function compareCategories(first: CategoryView, second: CategoryView): number {
  return first.sortOrder - second.sortOrder || first.slug.localeCompare(second.slug);
}
