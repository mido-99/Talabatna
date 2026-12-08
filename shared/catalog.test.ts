import { describe, expect, it } from 'vitest';
import { catalogIndex, createCatalogIndex } from './catalog';

describe('catalog search', () => {
  it('matches names while ignoring hamza and ta marbuta', () => {
    expect(catalogIndex.search('ارز')[0]?.slug).toBe('rice');
    expect(catalogIndex.search('جبنه')[0]?.slug).toBe('white-cheese');
    expect(catalogIndex.search('طماطم')[0]?.slug).toBe('tomato');
  });

  it('matches an alias and ranks name prefixes first', () => {
    expect(catalogIndex.search('بندوره')[0]?.slug).toBe('tomato');

    const items = createCatalogIndex([
      {
        slug: 'alias-only',
        name: 'شيء',
        aliases: ['خضار'],
        category: 'x',
        emoji: '🥬',
        unit: 'count',
      },
      { slug: 'name-first', name: 'خضار', aliases: [], category: 'x', emoji: '🥬', unit: 'count' },
    ]);
    expect(items.search('خضار').map((item) => item.slug)).toEqual(['name-first', 'alias-only']);
  });

  it('returns nothing for an empty or unmatched query', () => {
    expect(catalogIndex.search('   ')).toEqual([]);
    expect(catalogIndex.search('zzzz')).toEqual([]);
  });
});
