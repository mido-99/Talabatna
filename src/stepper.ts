import type { Cart } from '../shared/reducer';
import type { UnitId } from '../shared/units';
import { clampSteps } from '../shared/units';

/**
 * The unit an add op must carry: the Cart entry's unit when the item is
 * already there (an add in another unit is dropped by the reducer and the
 * server), else the Catalog item's default unit.
 */
export function addUnit(cart: Cart, item: string, defaultUnit: UnitId): UnitId {
  return cart.get(item)?.unit ?? defaultUnit;
}

/** One whole unit, in steps. */
export function initialSteps(): number {
  return 1;
}

/** One whole unit up or down, clamped and never below one. */
export function stepQuantity(steps: number, direction: 1 | -1): number {
  return Math.max(1, clampSteps(steps + direction));
}
