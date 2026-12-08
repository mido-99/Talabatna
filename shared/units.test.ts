import { describe, expect, it } from 'vitest';
import { clampSteps, maxSteps, qtyToDisplay, units } from './units';

describe('units', () => {
  it('lists the seven units with their step sizes', () => {
    expect(units.map((unit) => unit.id)).toEqual([
      'kilo',
      'count',
      'box',
      'bottle',
      'bag',
      'bunch',
      'liter',
    ]);
    expect(units.map((unit) => unit.stepsPerUnit)).toEqual([4, 1, 1, 1, 1, 1, 2]);
    expect(units.map((unit) => unit.label)).toEqual([
      'كيلو',
      'عدد',
      'علبة',
      'زجاجة',
      'كيس',
      'ربطة',
      'لتر',
    ]);
  });

  it('formats quarter kilos in Arabic', () => {
    expect(qtyToDisplay('kilo', 1)).toBe('ربع');
    expect(qtyToDisplay('kilo', 2)).toBe('نص');
    expect(qtyToDisplay('kilo', 3)).toBe('٣ ربع');
    expect(qtyToDisplay('kilo', 4)).toBe('١');
    expect(qtyToDisplay('kilo', 5)).toBe('١ وربع');
    expect(qtyToDisplay('kilo', 6)).toBe('١ ونص');
    expect(qtyToDisplay('kilo', 7)).toBe('١ و٣ ربع');
  });

  it('formats half liters in Arabic', () => {
    expect(qtyToDisplay('liter', 1)).toBe('نص');
    expect(qtyToDisplay('liter', 2)).toBe('١');
    expect(qtyToDisplay('liter', 3)).toBe('١ ونص');
  });

  it('formats whole-step units with Arabic-Indic digits', () => {
    expect(qtyToDisplay('count', 3)).toBe('٣');
    expect(qtyToDisplay('box', 12)).toBe('١٢');
    expect(qtyToDisplay('bottle', 2)).toBe('٢');
    expect(qtyToDisplay('bag', 1)).toBe('١');
    expect(qtyToDisplay('bunch', 5)).toBe('٥');
  });

  it('clamps quantities to 99 units', () => {
    expect(maxSteps('kilo')).toBe(396);
    expect(maxSteps('liter')).toBe(198);
    expect(maxSteps('box')).toBe(99);
    expect(clampSteps('kilo', 500)).toBe(396);
    expect(clampSteps('liter', 500)).toBe(198);
    expect(clampSteps('count', -2)).toBe(0);
    expect(clampSteps('liter', 5)).toBe(5);
  });
});
