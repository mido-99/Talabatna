import { describe, expect, it } from 'vitest';
import { createCatalogView } from './search';

describe('add page catalog view', () => {
  it('finds items ignoring hamza', () => {
    const view = createCatalogView([]);

    expect(view.search('ارز')[0]?.slug).toBe('rice');
    expect(view.search('بندوره')[0]?.slug).toBe('tomato');
  });

  it('ignores ta marbuta and ha when searching', () => {
    const view = createCatalogView([]);

    expect(view.search('جبنه').map((item) => item.slug)).toContain('white-cheese');
  });

  it('leaves hidden items out of the view and the search', () => {
    const view = createCatalogView([
      {
        id: 'item:tomato',
        kind: 'item',
        slug: 'tomato',
        name: 'طماطم',
        emoji: '🍅',
        categorySlug: 'vegetables',
        defaultUnit: 'kilo',
        hidden: true,
      },
    ]);

    expect(view.items.map((item) => item.slug)).not.toContain('tomato');
    expect(view.search('طماطم').map((item) => item.slug)).not.toContain('tomato');
  });

  it('searches a custom item and keeps aliases on an edited seed item', () => {
    const view = createCatalogView([
      {
        id: 'item:custom-item-1',
        kind: 'item',
        slug: 'custom-item-1',
        name: 'نوتيلا',
        emoji: '🍫',
        categorySlug: 'other',
        defaultUnit: 'box',
        hidden: false,
      },
      {
        id: 'item:rice',
        kind: 'item',
        slug: 'rice',
        name: 'أرز مصري',
        emoji: '🍚',
        categorySlug: 'grocery',
        defaultUnit: 'kilo',
        hidden: false,
      },
    ]);

    expect(view.search('نوتيلا')[0]?.slug).toBe('custom-item-1');
    expect(view.search('ارز')[0]?.name).toBe('أرز مصري');
  });
});
