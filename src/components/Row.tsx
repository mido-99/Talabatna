import { useState } from 'react';
import type { CatalogItem } from '../../shared/catalog';
import type { Cart } from '../../shared/reducer';
import { strings } from '../../shared/strings';
import { maxSteps, qtyToDisplay, units, type UnitId } from '../../shared/units';
import { initialSteps, stepQuantity } from '../stepper';

interface RowProps {
  readonly item: CatalogItem;
  readonly color: string;
  readonly cart: Cart;
  readonly onAdd: (steps: number) => void;
  readonly onEdit: () => void;
}

export function Row({ item, color, cart, onAdd, onEdit }: RowProps) {
  const entry = cart.get(item.slug);
  // The parent keys a Row by this unit, so a unit change remounts it with a
  // fresh quantity instead of keeping a step count from the old unit.
  const unit = entry?.unit ?? item.unit;
  const [steps, setSteps] = useState(initialSteps);

  return (
    <li
      className="flex flex-col gap-3 rounded-2xl border-2 border-dashed bg-[#fffaf0] p-3 dark:bg-[#16204a]"
      style={{ borderColor: color }}
    >
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className="text-3xl leading-none">
          {item.emoji}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-lg font-bold">{item.name}</p>
          {entry === undefined ? null : (
            <p className="mt-1 inline-flex rounded-full bg-[#1c2a5e]/10 px-2 py-0.5 text-sm font-bold dark:bg-white/10">
              {strings.addInCart} {qtyToDisplay(entry.qtySteps)} {unitLabel(entry.unit)}
            </p>
          )}
        </div>
        <button
          type="button"
          aria-label={`${strings.addEditItem} ${item.name}`}
          onClick={onEdit}
          className="flex min-h-12 min-w-12 items-center justify-center rounded-xl text-xl opacity-70 active:bg-[#1c2a5e]/10 dark:active:bg-white/10"
        >
          <span aria-hidden="true">✏️</span>
        </button>
      </div>
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          aria-label={`${strings.addAction} ${item.name}`}
          onClick={() => onAdd(steps)}
          className="min-h-12 rounded-xl bg-[#b3261e] px-5 text-lg font-black text-[#f7f1e3] active:bg-[#8f1e18]"
        >
          {strings.addAction}
        </button>
        <div role="group" aria-label={item.name} className="flex items-center gap-1">
          <button
            type="button"
            aria-label={`${strings.addLess} ${item.name}`}
            disabled={steps <= 1}
            onClick={() => setSteps((current) => stepQuantity(current, -1))}
            className="flex min-h-12 min-w-12 items-center justify-center rounded-xl bg-[#1c2a5e]/10 text-2xl font-black disabled:opacity-40 dark:bg-white/10"
          >
            −
          </button>
          <output className="min-w-24 whitespace-nowrap text-center text-base font-bold">
            {qtyToDisplay(steps)} {unitLabel(unit)}
          </output>
          <button
            type="button"
            aria-label={`${strings.addMore} ${item.name}`}
            disabled={steps >= maxSteps}
            onClick={() => setSteps((current) => stepQuantity(current, 1))}
            className="flex min-h-12 min-w-12 items-center justify-center rounded-xl bg-[#1c2a5e]/10 text-2xl font-black disabled:opacity-40 dark:bg-white/10"
          >
            +
          </button>
        </div>
      </div>
    </li>
  );
}

function unitLabel(unit: UnitId): string {
  return units.find((candidate) => candidate.id === unit)?.label ?? '';
}
