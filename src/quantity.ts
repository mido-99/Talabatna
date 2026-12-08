import { strings } from '../shared/strings';
import { qtyToDisplay, units, type UnitId } from '../shared/units';

/** Quantity plus its Unit label, e.g. half a kilo, using the shared step rules. */
export function quantityLabel(unit: UnitId, steps: number): string {
  const definition = units.find((candidate) => candidate.id === unit);
  const display = qtyToDisplay(unit, steps);
  return definition === undefined ? display : `${display} ${definition.label}`;
}

/** Arabic-Indic digits for counts and badges. */
export function arabicCount(value: number): string {
  return String(value).replace(/[0-9]/g, (digit) => strings.arabicDigits[Number(digit)]);
}
