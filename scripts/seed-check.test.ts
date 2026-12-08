import { describe, expect, it } from 'vitest';
import seed from '../data/catalog.seed.json';
import { validateSeed } from './seed-check';

describe('catalog seed', () => {
  it('seed is valid', () => {
    expect(validateSeed(seed)).toEqual([]);
  });

  it('reports a duplicate slug and an unknown unit', () => {
    const broken = structuredClone(seed);
    broken.items[1].slug = broken.items[0].slug;
    broken.items[2].unit = 'sack';

    expect(validateSeed(broken)).toEqual(
      expect.arrayContaining([
        expect.stringContaining('is duplicated'),
        expect.stringContaining('unit must be one of the fixed units'),
      ]),
    );
  });

  it('reserves the custom- slug prefix for generated slugs', () => {
    const broken = structuredClone(seed);
    broken.items[0].slug = 'custom-item-x';

    expect(validateSeed(broken)).toEqual(
      expect.arrayContaining([expect.stringContaining('reserved custom- prefix')]),
    );
  });

  it('accepts an upper-case hex colour like the API does', () => {
    const upper = structuredClone(seed);
    upper.categories[0].color = upper.categories[0].color.toUpperCase().replace('#', '#');

    expect(validateSeed(upper)).toEqual([]);
  });
});
