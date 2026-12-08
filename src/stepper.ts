import type { Cart } from '../shared/reducer';
import type { UnitId } from '../shared/units';
import { clampSteps, stepsPerUnit } from '../shared/units';

/**
 * The unit an add op must carry: the Cart entry's unit when the item is
 * already there (an add in another unit is dropped by the reducer and the
 * server), else the Catalog item's default unit.
 */
export function addUnit(cart: Cart, item: string, defaultUnit: UnitId): UnitId {
  return cart.get(item)?.unit ?? defaultUnit;
}

/** One whole unit in integer steps, e.g. 4 for a kilo and 2 for a litre. */
export function initialSteps(unit: UnitId): number {
  return stepsPerUnit(unit);
}

/** One step up or down within the unit, clamped and never below one step. */
export function stepQuantity(unit: UnitId, steps: number, direction: 1 | -1): number {
  return Math.max(1, clampSteps(unit, steps + direction));
}
