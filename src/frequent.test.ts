import { describe, expect, it } from 'vitest';
import { frequentItems } from './frequent';
import { createCatalogView } from './search';

describe('frequent items', () => {
  it('orders by count', () => {
    const view = createCatalogView([]);

    const ranked = frequentItems(
      [
        { item: 'tomato', count: 2, rank: 0 },
        { item: 'rice', count: 5, rank: 0 },
        { item: 'cucumber', count: 3, rank: 0 },
      ],
      view,
    );

    expect(ranked.map((item) => item.slug)).toEqual(['rice', 'cucumber', 'tomato']);
  });

  it('drops hidden, unknown and never-bought items', () => {
    const view = createCatalogView([
      {
        id: 'item:rice',
        kind: 'item',
        slug: 'rice',
        name: 'رز',
        emoji: '🍚',
        categorySlug: 'grocery',
        defaultUnit: 'kilo',
        hidden: true,
      },
    ]);

    const ranked = frequentItems(
      [
        { item: 'rice', count: 9, rank: 0 },
        { item: 'not-in-catalog', count: 4, rank: 0 },
        { item: 'tomato', count: 0, rank: 0 },
        { item: 'cucumber', count: 1, rank: 0 },
      ],
      view,
    );

    expect(ranked.map((item) => item.slug)).toEqual(['cucumber']);
  });

  it('keeps the server order for equal counts and honours the limit', () => {
    const view = createCatalogView([]);

    const ranked = frequentItems(
      [
        { item: 'cucumber', count: 1, rank: 2 },
        { item: 'tomato', count: 2, rank: 1 },
        { item: 'rice', count: 2, rank: 0 },
      ],
      view,
      2,
    );

    expect(ranked.map((item) => item.slug)).toEqual(['rice', 'tomato']);
  });
});
