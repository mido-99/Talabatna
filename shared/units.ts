import { strings } from './strings.js';

export const units = [
  { id: 'kilo', label: strings.unitKilo },
  { id: 'count', label: strings.unitCount },
  { id: 'box', label: strings.unitBox },
  { id: 'bottle', label: strings.unitBottle },
  { id: 'bag', label: strings.unitBag },
  { id: 'bunch', label: strings.unitBunch },
  { id: 'liter', label: strings.unitLiter },
  { id: 'plate', label: strings.unitPlate },
] as const;

export type UnitId = (typeof units)[number]['id'];

export type UnitDefinition = (typeof units)[number];

/** Quantities are whole numbers in every unit, so a step is one unit. */
export const maxSteps = 99;

export function clampSteps(steps: number): number {
  return Math.min(maxSteps, Math.max(0, Math.trunc(steps)));
}

export function qtyToDisplay(steps: number): string {
  return toArabicDigits(steps);
}

export function toArabicDigits(value: number): string {
  return String(value).replace(/[0-9]/g, (digit) => strings.arabicDigits[Number(digit)]);
}
