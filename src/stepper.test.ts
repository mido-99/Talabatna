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

  it('starts the quantity at one whole unit in integer steps', () => {
    expect(initialSteps('kilo')).toBe(4);
    expect(initialSteps('liter')).toBe(2);
    expect(initialSteps('count')).toBe(1);
    expect(initialSteps('box')).toBe(1);
  });

  it('moves one step at a time and never drops below one step', () => {
    expect(stepQuantity('kilo', 4, 1)).toBe(5);
    expect(stepQuantity('kilo', 4, -1)).toBe(3);
    expect(stepQuantity('kilo', 1, -1)).toBe(1);
  });

  it('clamps to the maximum quantity of the unit', () => {
    expect(stepQuantity('kilo', maxSteps('kilo'), 1)).toBe(maxSteps('kilo'));
  });
});
