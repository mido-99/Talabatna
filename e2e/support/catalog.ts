/**
 * Playwright's ESM loader needs an explicit JSON import attribute, which the
 * app's own modules do not carry (Vite handles plain JSON imports). The specs
 * therefore read the bundled seed here and keep the shared types only.
 */

import seed from '../../data/catalog.seed.json' with { type: 'json' };
import type { CatalogCategory, CatalogItem, CatalogSeed } from '../../shared/catalog';

const catalogSeed = seed as CatalogSeed;

export function seedItem(slug: string): CatalogItem {
  const item = catalogSeed.items.find((candidate) => candidate.slug === slug);
  if (item === undefined) {
    throw new Error(`the Catalog seed has no item "${slug}"`);
  }
  return item;
}

export function seedCategory(slug: string): CatalogCategory {
  const category = catalogSeed.categories.find((candidate) => candidate.slug === slug);
  if (category === undefined) {
    throw new Error(`the Catalog seed has no Category "${slug}"`);
  }
  return category;
}

export function seedCategoryItems(slug: string): readonly CatalogItem[] {
  return catalogSeed.items.filter((item) => item.category === slug);
}
