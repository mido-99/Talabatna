import { describe, expect, it } from 'vitest';
import type { CatalogSeed } from '../shared/catalog';
import { buildCatalogView } from './catalogView';
import type { CatalogRow } from './db';

const seed: CatalogSeed = {
  categories: [
    { slug: 'veg', name: 'خضار', color: '#1f7a4d', sortOrder: 0 },
    { slug: 'dairy', name: 'ألبان', color: '#2f6fd6', sortOrder: 1 },
  ],
  items: [
    {
      slug: 'tomato',
      name: 'طماطم',
      aliases: ['بندورة'],
      category: 'veg',
      emoji: '🍅',
      unit: 'kilo',
    },
    {
      slug: 'cucumber',
      name: 'خيار',
      aliases: ['خيار بلدي'],
      category: 'veg',
      emoji: '🥒',
      unit: 'kilo',
    },
    { slug: 'milk', name: 'لبن', aliases: [], category: 'dairy', emoji: '🥛', unit: 'bottle' },
  ],
};

describe('catalog view', () => {
  it('catalog merge overlays override rows by slug', () => {
    const rows: CatalogRow[] = [
      {
        id: 'category:veg',
        kind: 'category',
        slug: 'veg',
        name: 'خضروات',
        color: '#123456',
        sortOrder: 0,
        hidden: true,
      },
      {
        id: 'item:tomato',
        kind: 'item',
        slug: 'tomato',
        name: 'طماطم بلدي',
        emoji: '🍅',
        categorySlug: 'veg',
        defaultUnit: 'count',
        hidden: false,
      },
      {
        id: 'category:custom-cat',
        kind: 'category',
        slug: 'custom-cat',
        name: 'حوايج',
        color: '#654321',
        sortOrder: 5,
        hidden: false,
      },
      {
        id: 'item:custom-item-1',
        kind: 'item',
        slug: 'custom-item-1',
        name: 'شنطة',
        emoji: '🧺',
        categorySlug: 'custom-cat',
        defaultUnit: 'box',
        hidden: false,
      },
    ];

    const view = buildCatalogView(rows, seed);

    expect(view.items.get('cucumber')).toEqual({
      slug: 'cucumber',
      name: 'خيار',
      emoji: '🥒',
      aliases: ['خيار بلدي'],
      categorySlug: 'veg',
      defaultUnit: 'kilo',
      hidden: false,
    });
    expect(view.items.get('tomato')).toMatchObject({
      name: 'طماطم بلدي',
      defaultUnit: 'count',
      aliases: ['بندورة'],
    });
    expect(view.categories.find((category) => category.slug === 'veg')).toMatchObject({
      name: 'خضروات',
      color: '#123456',
      hidden: true,
    });
    expect(view.categories.find((category) => category.slug === 'custom-cat')).toMatchObject({
      name: 'حوايج',
    });
    expect(view.items.get('custom-item-1')).toMatchObject({ name: 'شنطة', aliases: [] });
  });
});
