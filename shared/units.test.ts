import { describe, expect, it } from 'vitest';
import { clampSteps, maxSteps, qtyToDisplay, units } from './units';

describe('units', () => {
  it('lists the eight units', () => {
    expect(units.map((unit) => unit.id)).toEqual([
      'kilo',
      'count',
      'box',
      'bottle',
      'bag',
      'bunch',
      'liter',
      'plate',
    ]);
    expect(units.map((unit) => unit.label)).toEqual([
      'كيلو',
      'عدد',
      'علبة',
      'زجاجة',
      'كيس',
      'ربطة',
      'لتر',
      'طبق',
    ]);
  });

  it('shows whole quantities with Arabic-Indic digits', () => {
    expect(qtyToDisplay(1)).toBe('١');
    expect(qtyToDisplay(3)).toBe('٣');
    expect(qtyToDisplay(12)).toBe('١٢');
  });

  it('clamps quantities to 99 whole units', () => {
    expect(maxSteps).toBe(99);
    expect(clampSteps(500)).toBe(99);
    expect(clampSteps(-2)).toBe(0);
    expect(clampSteps(5)).toBe(5);
  });
});
