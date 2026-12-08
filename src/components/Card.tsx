import { strings } from '../../shared/strings';
import type { CartState } from '../../shared/ops';
import type { SwipeMapping } from '../db';
import { readableInk } from '../ink';
import { quantityLabel } from '../quantity';
import type { CartLine } from '../sort';
import { useSwipe } from '../swipe';

interface CardProps {
  readonly line: CartLine;
  readonly mapping: SwipeMapping;
  readonly highlighted: boolean;
  readonly showCategoryDot: boolean;
  readonly addedBy: string;
  readonly onOpen: (item: string) => void;
  readonly onSwipe: (state: CartState) => void;
}

export function Card({
  line,
  mapping,
  highlighted,
  showCategoryDot,
  addedBy,
  onOpen,
  onSwipe,
}: CardProps) {
  const { entry, item, category } = line;
  const bought = entry.state === 'bought';
  const swipe = useSwipe({ state: entry.state, mapping, onSwipe });

  return (
    <div
      {...swipe.handlers}
      data-testid={`cart-card-${line.item.slug}`}
      className={`relative touch-pan-y select-none motion-reduce:transition-none ${
        swipe.dragging ? '' : 'transition-transform duration-150 ease-out'
      }`}
      style={{ transform: `translateX(${swipe.offset}px)` }}
    >
      <button
        type="button"
        onClick={() => onOpen(item.slug)}
        className={`relative flex min-h-[68px] w-full items-center gap-3 overflow-hidden rounded-2xl bg-[#fffaf0] px-3 py-2 text-start text-[#1c2a5e] shadow-[0_1px_4px_rgba(28,42,94,0.22)] transition-opacity duration-150 motion-reduce:transition-none ${
          bought ? 'opacity-60' : ''
        } ${highlighted ? 'ring-4 ring-[#e8a317]' : ''}`}
      >
        {showCategoryDot ? (
          <span
            aria-hidden="true"
            className="h-2.5 w-2.5 shrink-0 rounded-full"
            style={{ backgroundColor: category.color }}
          />
        ) : null}
        <span aria-hidden="true" className="shrink-0 text-[34px] leading-none">
          {item.emoji}
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span
            className={`truncate text-[20px] font-bold leading-tight ${
              bought ? 'line-through decoration-2' : ''
            }`}
          >
            {item.name}
          </span>
          {entry.note !== '' ? (
            <span className="truncate text-sm font-semibold opacity-75">{entry.note}</span>
          ) : null}
          {addedBy !== '' ? (
            <span className="truncate text-xs font-semibold opacity-65">
              {strings.cartAddedBy} {addedBy}
            </span>
          ) : null}
        </span>
        <span
          className="shrink-0 rounded-full px-2.5 py-1 text-sm font-black"
          style={{ backgroundColor: category.color, color: readableInk(category.color) }}
        >
          {quantityLabel(entry.unit, entry.qtySteps)}
        </span>
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-1.5 rounded-[11px] border-2 border-dashed"
          style={{ borderColor: category.color }}
        />
        {bought ? (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-3 top-1/2 border-t-2 border-dashed"
            style={{ borderColor: category.color }}
          />
        ) : null}
      </button>
    </div>
  );
}
