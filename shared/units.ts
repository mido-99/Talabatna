import { strings } from './strings.js';

export const units = [
  { id: 'kilo', label: strings.unitKilo, stepsPerUnit: 4 },
  { id: 'count', label: strings.unitCount, stepsPerUnit: 1 },
  { id: 'box', label: strings.unitBox, stepsPerUnit: 1 },
  { id: 'bottle', label: strings.unitBottle, stepsPerUnit: 1 },
  { id: 'bag', label: strings.unitBag, stepsPerUnit: 1 },
  { id: 'bunch', label: strings.unitBunch, stepsPerUnit: 1 },
  { id: 'liter', label: strings.unitLiter, stepsPerUnit: 2 },
] as const;

export type UnitId = (typeof units)[number]['id'];

export type UnitDefinition = (typeof units)[number];

const maxQuantity = 99;

function unitById(unit: UnitId): UnitDefinition {
  const definition = units.find((candidate) => candidate.id === unit);
  if (definition === undefined) {
    throw new Error(`Unknown unit: ${unit}`);
  }
  return definition;
}

export function stepsPerUnit(unit: UnitId): number {
  return unitById(unit).stepsPerUnit;
}

export function maxSteps(unit: UnitId): number {
  return maxQuantity * stepsPerUnit(unit);
}

export function clampSteps(unit: UnitId, steps: number): number {
  return Math.min(maxSteps(unit), Math.max(0, Math.trunc(steps)));
}

export function qtyToDisplay(unit: UnitId, steps: number): string {
  const definition = unitById(unit);
  const whole = Math.floor(steps / definition.stepsPerUnit);
  const remainder = steps % definition.stepsPerUnit;
  return quantityText(definition.stepsPerUnit, whole, remainder);
}

function quantityText(stepsPerUnit: number, whole: number, remainder: number): string {
  const wholeText = toArabicDigits(whole);

  if (stepsPerUnit === 2 && remainder === 1) {
    return whole === 0 ? strings.qtyHalf : `${wholeText} ${strings.qtyAndHalf}`;
  }

  if (stepsPerUnit === 4) {
    if (remainder === 1) {
      return whole === 0 ? strings.qtyQuarter : `${wholeText} ${strings.qtyAndQuarter}`;
    }
    if (remainder === 2) {
      return whole === 0 ? strings.qtyHalf : `${wholeText} ${strings.qtyAndHalf}`;
    }
    if (remainder === 3) {
      return whole === 0 ? strings.qtyThreeQuarters : `${wholeText} ${strings.qtyAndThreeQuarters}`;
    }
  }

  return wholeText;
}

export function toArabicDigits(value: number): string {
  return String(value).replace(/[0-9]/g, (digit) => strings.arabicDigits[Number(digit)]);
}
