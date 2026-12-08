import { describe, expect, it } from 'vitest';
import type { CatalogSeed } from '../shared/catalog';
import type { CartEntry } from '../shared/reducer';
import { buildCatalogView } from './catalogView';
import { buildShareText, neededShareLines, whatsappShareUrl } from './share';

const seed: CatalogSeed = {
  categories: [
    { slug: 'veg', name: 'خضار', color: '#1f7a4d', sortOrder: 0 },
    { slug: 'dairy', name: 'ألبان', color: '#2f6fd6', sortOrder: 1 },
  ],
  items: [
    { slug: 'tomato', name: 'طماطم', aliases: [], category: 'veg', emoji: '🍅', unit: 'kilo' },
    { slug: 'milk', name: 'لبن', aliases: [], category: 'dairy', emoji: '🥛', unit: 'bottle' },
    { slug: 'eggs', name: 'بيض', aliases: [], category: 'dairy', emoji: '🥚', unit: 'box' },
  ],
};

function entry(item: string, state: CartEntry['state'], qtySteps: number): CartEntry {
  return { item, qtySteps, unit: 'kilo', note: '', state, contributors: ['member-1'] };
}

describe('share', () => {
  it('builds whatsapp text', () => {
    const text = buildShareText([
      { name: 'طماطم', quantity: 'ربع كيلو', category: 'خضار' },
      { name: 'خيار', quantity: '٢ كيلو', category: 'خضار' },
      { name: 'لبن', quantity: 'نص لتر', category: 'ألبان' },
    ]);

    expect(text).toBe(
      'طلبات السلة\n\nخضار:\n- طماطم: ربع كيلو\n- خيار: ٢ كيلو\n\nألبان:\n- لبن: نص لتر',
    );
  });

  it('puts the text in a wa.me link', () => {
    const text = buildShareText([{ name: 'طماطم', quantity: 'ربع كيلو', category: 'خضار' }]);
    const prefix = 'https://wa.me/?text=';

    expect(whatsappShareUrl(text).startsWith(prefix)).toBe(true);
    expect(decodeURIComponent(whatsappShareUrl(text).slice(prefix.length))).toBe(text);
  });

  it('shares only the items still needed', () => {
    const catalog = buildCatalogView([], seed);
    const cart = new Map(
      [entry('tomato', 'needed', 2), entry('milk', 'bought', 1), entry('eggs', 'later', 1)].map(
        (cartEntry) => [cartEntry.item, cartEntry],
      ),
    );

    expect(neededShareLines(cart, catalog)).toEqual([
      { name: 'طماطم', quantity: 'نص كيلو', category: 'خضار' },
    ]);
  });
});
