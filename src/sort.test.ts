import { describe, expect, it } from 'vitest';
import type { CatalogSeed } from '../shared/catalog';
import type { CartState } from '../shared/ops';
import { buildCatalogView } from './catalogView';
import type { ClientCart, ClientCartEntry } from './db';
import { arrangeCart } from './sort';

const seed: CatalogSeed = {
  categories: [
    { slug: 'veg', name: 'خضار', color: '#1f7a4d', sortOrder: 0 },
    { slug: 'dairy', name: 'ألبان', color: '#2f6fd6', sortOrder: 1 },
  ],
  items: [
    { slug: 'tomato', name: 'طماطم', aliases: [], category: 'veg', emoji: '🍅', unit: 'kilo' },
    { slug: 'cucumber', name: 'خيار', aliases: [], category: 'veg', emoji: '🥒', unit: 'kilo' },
    { slug: 'milk', name: 'لبن', aliases: [], category: 'dairy', emoji: '🥛', unit: 'bottle' },
    { slug: 'eggs', name: 'بيض', aliases: [], category: 'dairy', emoji: '🥚', unit: 'box' },
  ],
};

function entry(item: string, state: CartState = 'needed', addedAt = 0): ClientCartEntry {
  return {
    item,
    qtySteps: 1,
    unit: 'kilo',
    note: '',
    state,
    contributors: ['member-1'],
    addedAt,
  };
}

function cartOf(...entries: readonly ClientCartEntry[]): ClientCart {
  return new Map(entries.map((cartEntry) => [cartEntry.item, cartEntry]));
}

function slugs(lines: readonly { readonly item: { readonly slug: string } }[]): string[] {
  return lines.map((line) => line.item.slug);
}

describe('cart arrangement', () => {
  it('flat sorts ignore category', () => {
    const catalog = buildCatalogView([], seed);
    const cart = cartOf(entry('tomato'), entry('milk'), entry('cucumber'), entry('eggs'));

    const arrangement = arrangeCart({ cart, catalog, sort: 'az' });

    expect(arrangement.mode).toBe('flat');
    expect(arrangement.groups).toEqual([]);
    expect(slugs(arrangement.lines)).toEqual(['eggs', 'cucumber', 'tomato', 'milk']);
  });

  it('bought cards sink to the bottom of their field', () => {
    const catalog = buildCatalogView([], seed);
    const cart = cartOf(
      entry('tomato', 'bought'),
      entry('cucumber'),
      entry('eggs', 'bought'),
      entry('milk'),
    );

    const arrangement = arrangeCart({ cart, catalog, sort: 'category' });

    expect(arrangement.mode).toBe('sections');
    expect(slugs(arrangement.groups.find((group) => group.key === 'veg')?.lines ?? [])).toEqual([
      'cucumber',
      'tomato',
    ]);
    expect(slugs(arrangement.groups.find((group) => group.key === 'dairy')?.lines ?? [])).toEqual([
      'milk',
      'eggs',
    ]);
  });

  it('later entries leave the fields for one section', () => {
    const catalog = buildCatalogView([], seed);
    const cart = cartOf(entry('tomato', 'later'), entry('milk'), entry('cucumber', 'later'));

    const arrangement = arrangeCart({ cart, catalog, sort: 'category' });
    expect(slugs(arrangement.later)).toEqual(['cucumber', 'tomato']);
    expect(slugs(arrangement.groups.flatMap((group) => group.lines))).toEqual(['milk']);

    const flat = arrangeCart({ cart, catalog, sort: 'az' });
    expect(slugs(flat.later)).toEqual(['cucumber', 'tomato']);
    expect(slugs(flat.lines)).toEqual(['milk']);
  });

  it('last added uses server time', () => {
    const catalog = buildCatalogView([], seed);
    const cart = cartOf(
      entry('tomato', 'needed', 1_000),
      entry('milk', 'needed', 3_000),
      entry('cucumber', 'needed', 2_000),
    );

    const last = arrangeCart({ cart, catalog, sort: 'lastAdded' });
    expect(slugs(last.lines)).toEqual(['milk', 'cucumber', 'tomato']);

    const first = arrangeCart({ cart, catalog, sort: 'firstAdded' });
    expect(slugs(first.lines)).toEqual(['tomato', 'cucumber', 'milk']);
  });
});
