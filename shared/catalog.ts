import seed from '../data/catalog.seed.json' with { type: 'json' };
import { fold } from './fold.js';
import type { UnitId } from './units.js';

export interface CatalogCategory {
  readonly slug: string;
  readonly name: string;
  readonly color: string;
  readonly sortOrder: number;
}

export interface CatalogItem {
  readonly slug: string;
  readonly name: string;
  readonly aliases: readonly string[];
  readonly category: string;
  readonly emoji: string;
  readonly unit: UnitId;
}

export interface CatalogSeed {
  readonly categories: readonly CatalogCategory[];
  readonly items: readonly CatalogItem[];
}

export const catalogSeed = seed as CatalogSeed;

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/**
 * True for one emoji grapheme (an optional variation selector or ZWJ join
 * still counts as one), which is what the Catalog shows per item.
 */
export function isSingleEmoji(value: string): boolean {
  if (!/\p{Extended_Pictographic}/u.test(value)) {
    return false;
  }
  return [...graphemes.segment(value)].length === 1;
}

interface IndexedItem {
  readonly item: CatalogItem;
  readonly foldedName: string;
  readonly foldedAliases: readonly string[];
}

export interface CatalogSearchIndex {
  search(query: string): CatalogItem[];
}

/**
 * Matches the folded name and aliases, so "ارز" finds "أرز" and "جبنه" finds
 * "جبنة". Prefix matches rank above matches inside a word.
 */
export function createCatalogIndex(items: readonly CatalogItem[]): CatalogSearchIndex {
  const indexed: IndexedItem[] = items.map((item) => ({
    item,
    foldedName: fold(item.name),
    foldedAliases: item.aliases.map(fold),
  }));

  return {
    search(query: string): CatalogItem[] {
      const needle = fold(query.trim());
      if (needle === '') {
        return [];
      }

      return indexed
        .map((entry) => ({ entry, rank: matchRank(entry, needle) }))
        .filter(({ rank }) => rank < 4)
        .sort((first, second) => first.rank - second.rank)
        .map(({ entry }) => entry.item);
    },
  };
}

function matchRank(entry: IndexedItem, needle: string): number {
  if (entry.foldedName.startsWith(needle)) {
    return 0;
  }
  if (entry.foldedAliases.some((alias) => alias.startsWith(needle))) {
    return 1;
  }
  if (entry.foldedName.includes(needle)) {
    return 2;
  }
  if (entry.foldedAliases.some((alias) => alias.includes(needle))) {
    return 3;
  }
  return 4;
}

export const catalogIndex = createCatalogIndex(catalogSeed.items);
