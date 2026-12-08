import type { CatalogItem } from '../shared/catalog';
import type { PurchaseCountRow } from './db';
import type { CatalogView } from './search';

/**
 * The Family's most bought Catalog items, highest count first. Ties keep the
 * server order (the stored rank) (count desc, then most recent), and hidden, unknown and
 * never-bought items never show.
 */
export function frequentItems(
  counts: readonly PurchaseCountRow[],
  view: CatalogView,
  limit = 8,
): CatalogItem[] {
  const bySlug = new Map(view.items.map((item) => [item.slug, item]));
  const ranked: { readonly item: CatalogItem; readonly count: number; readonly rank: number }[] =
    [];

  for (const row of counts) {
    const item = bySlug.get(row.item);
    if (item !== undefined && row.count > 0) {
      ranked.push({ item, count: row.count, rank: row.rank });
    }
  }

  ranked.sort((first, second) => second.count - first.count || first.rank - second.rank);
  return ranked.slice(0, limit).map(({ item }) => item);
}
