import { fold } from '../shared/fold';
import type { CatalogView, CategoryView, ItemView } from './catalogView';
import type { CartSort, ClientCart, ClientCartEntry } from './db';

export interface CartLine {
  readonly item: ItemView;
  readonly entry: ClientCartEntry;
  readonly category: CategoryView;
}

export interface CartGroup {
  readonly key: string;
  readonly title: string;
  readonly color: string;
  readonly lines: readonly CartLine[];
}

export interface CartArrangement {
  readonly mode: 'sections' | 'flat';
  readonly groups: readonly CartGroup[];
  readonly lines: readonly CartLine[];
  readonly later: readonly CartLine[];
}

export interface ArrangeOptions {
  readonly cart: ClientCart;
  readonly catalog: CatalogView;
  readonly sort: CartSort;
}

/**
 * Category sort keeps the saturated fields; every other sort is one flat list
 * with a category dot. Bought cards sink to the bottom, and Later leaves the
 * list for its own collapsed section in both modes.
 */
export function arrangeCart(options: ArrangeOptions): CartArrangement {
  const { cart, catalog, sort } = options;
  const categoriesBySlug = new Map(catalog.categories.map((category) => [category.slug, category]));
  const active: CartLine[] = [];
  const later: CartLine[] = [];

  for (const entry of cart.values()) {
    const line = toLine(entry, catalog, categoriesBySlug);
    if (line === null) {
      continue;
    }
    if (entry.state === 'later') {
      later.push(line);
    } else {
      active.push(line);
    }
  }

  later.sort(compareByName);

  if (sort === 'category') {
    return { mode: 'sections', groups: groupByCategory(active), lines: [], later };
  }
  return { mode: 'flat', groups: [], lines: flatList(active, sort), later };
}

function toLine(
  entry: ClientCartEntry,
  catalog: CatalogView,
  categoriesBySlug: ReadonlyMap<string, CategoryView>,
): CartLine | null {
  const item = catalog.items.get(entry.item);
  if (item === undefined) {
    return null;
  }
  const category = categoriesBySlug.get(item.categorySlug);
  return category === undefined ? null : { item, entry, category };
}

function groupByCategory(lines: readonly CartLine[]): CartGroup[] {
  const buckets = new Map<string, { category: CategoryView; lines: CartLine[] }>();

  for (const line of lines) {
    const bucket = buckets.get(line.category.slug);
    if (bucket === undefined) {
      buckets.set(line.category.slug, { category: line.category, lines: [line] });
    } else {
      bucket.lines.push(line);
    }
  }

  return [...buckets.values()]
    .sort(
      (first, second) =>
        first.category.sortOrder - second.category.sortOrder ||
        compareNames(first.category.name, second.category.name),
    )
    .map(({ category, lines: groupLines }) => ({
      key: category.slug,
      title: category.name,
      color: category.color,
      lines: sinkBought(groupLines),
    }));
}

function sinkBought(lines: readonly CartLine[]): CartLine[] {
  const needed = lines.filter((line) => line.entry.state !== 'bought').sort(compareByName);
  const bought = lines.filter((line) => line.entry.state === 'bought').sort(compareByName);
  return [...needed, ...bought];
}

function flatList(lines: readonly CartLine[], sort: CartSort): CartLine[] {
  const sorted = [...lines].sort((first, second) => compareLines(first, second, sort));
  return [
    ...sorted.filter((line) => line.entry.state !== 'bought'),
    ...sorted.filter((line) => line.entry.state === 'bought'),
  ];
}

function compareLines(first: CartLine, second: CartLine, sort: CartSort): number {
  switch (sort) {
    case 'lastAdded':
      return timeOf(second) - timeOf(first) || compareByName(first, second);
    case 'firstAdded':
      return timeOf(first) - timeOf(second) || compareByName(first, second);
    case 'category':
    case 'az':
      return compareByName(first, second);
  }
}

function timeOf(line: CartLine): number {
  return line.entry.addedAt;
}

function compareByName(first: CartLine, second: CartLine): number {
  return compareNames(first.item.name, second.item.name);
}

function compareNames(first: string, second: string): number {
  return fold(first).localeCompare(fold(second), 'ar');
}
