import {
  catalogSeed,
  createCatalogIndex,
  type CatalogCategory,
  type CatalogItem,
} from '../shared/catalog';
import type { CatalogRow } from './db';

export interface CatalogView {
  readonly categories: readonly CatalogCategory[];
  readonly items: readonly CatalogItem[];
  readonly search: (query: string) => CatalogItem[];
}

/**
 * The bundled seed with the Family's catalog overrides laid on top: an
 * override row overlays its fields onto the seeded row by slug and keeps the
 * seeded aliases, a custom row has no aliases, and hidden rows drop out.
 * Absent seeded rows are pristine and shown with seed values.
 */
export function createCatalogView(overrides: readonly CatalogRow[]): CatalogView {
  const categories = new Map<string, CatalogCategory>(
    catalogSeed.categories.map((category) => [category.slug, category]),
  );
  const items = new Map<string, CatalogItem>(catalogSeed.items.map((item) => [item.slug, item]));
  const hidden = new Set<string>();

  for (const row of overrides) {
    if (row.kind === 'category') {
      categories.set(row.slug, {
        slug: row.slug,
        name: row.name,
        color: row.color,
        sortOrder: row.sortOrder,
      });
      continue;
    }

    const seeded = items.get(row.slug);
    items.set(row.slug, {
      slug: row.slug,
      name: row.name,
      aliases: seeded?.aliases ?? [],
      category: row.categorySlug,
      emoji: row.emoji,
      unit: row.defaultUnit,
    });
    if (row.hidden) {
      hidden.add(row.slug);
    } else {
      hidden.delete(row.slug);
    }
  }

  const sortOrder = new Map([...categories].map(([slug, category]) => [slug, category.sortOrder]));
  const visible = [...items.values()]
    .filter((item) => !hidden.has(item.slug))
    .sort(
      (first, second) =>
        (sortOrder.get(first.category) ?? 0) - (sortOrder.get(second.category) ?? 0) ||
        first.name.localeCompare(second.name, 'ar'),
    );
  const index = createCatalogIndex(visible);

  return {
    categories: [...categories.values()].sort(
      (first, second) => first.sortOrder - second.sortOrder,
    ),
    items: visible,
    search: index.search,
  };
}
