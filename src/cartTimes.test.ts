import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Cart, CartEntry } from '../shared/reducer';
import { clearLocalData, readCartTimes, recordCartTimes } from './db';

function entry(item: string): CartEntry {
  return { item, qtySteps: 1, unit: 'kilo', note: '', state: 'needed', contributors: ['m-1'] };
}

function cartOf(...items: readonly string[]): Cart {
  return new Map(items.map((item) => [item, entry(item)]));
}

describe('cart times', () => {
  beforeEach(async () => {
    await clearLocalData();
  });

  it('keeps same-millisecond additions in insertion order', async () => {
    await recordCartTimes(new Map(), cartOf('tomato', 'cucumber', 'eggs'));

    const times = await readCartTimes();
    const tomato = times.get('tomato') ?? 0;
    expect(times.get('cucumber')).toBe(tomato + 1);
    expect(times.get('eggs')).toBe(tomato + 2);
  });
});
