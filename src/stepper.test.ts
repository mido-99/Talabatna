import { describe, expect, it } from 'vitest';
import type { Cart } from '../shared/reducer';
import { maxSteps } from '../shared/units';
import { addUnit, initialSteps, stepQuantity } from './stepper';

function cartWith(unit: 'kilo' | 'count', qtySteps: number): Cart {
  return new Map([
    [
      'tomato',
      {
        item: 'tomato',
        qtySteps,
        unit,
        note: '',
        state: 'needed',
        contributors: ['member-1'],
      },
    ],
  ]);
}

describe('add page stepper', () => {
  it('uses the cart entry unit when the item is already in the cart', () => {
    expect(addUnit(cartWith('count', 2), 'tomato', 'kilo')).toBe('count');
    expect(addUnit(new Map(), 'tomato', 'kilo')).toBe('kilo');
  });

  it('starts the quantity at one whole unit', () => {
    expect(initialSteps()).toBe(1);
  });

  it('moves one whole unit at a time and never drops below one', () => {
    expect(stepQuantity(4, 1)).toBe(5);
    expect(stepQuantity(4, -1)).toBe(3);
    expect(stepQuantity(1, -1)).toBe(1);
  });

  it('clamps to the maximum quantity', () => {
    expect(stepQuantity(maxSteps, 1)).toBe(maxSteps);
  });
});
