import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { strings } from '../../shared/strings';
import { Card } from '../components/Card';
import { DetailSheet } from '../components/DetailSheet';
import { useBackLayer } from '../useBackLayer';
import { FinishBar } from '../components/FinishBar';
import { Section } from '../components/Section';
import { buildCatalogView, type CatalogView } from '../catalogView';
import {
  db,
  getSetting,
  readCart,
  readSwipeActions,
  writeSetting,
  type CartSort,
  type ClientCart,
} from '../db';
import { clearHighlightItem, getHighlightItem, subscribeHighlight } from '../highlight';
import { contributorNames } from '../members';
import {
  cartWithoutPending,
  flushRemove,
  getPending,
  onRemoveError,
  requestRemove,
  subscribePending,
} from '../pendingRemove';
import { arabicCount } from '../quantity';
import { buildShareText, neededShareLines, whatsappShareUrl } from '../share';
import { arrangeCart, type CartLine } from '../sort';
import { submitOp } from '../sync';
import { defaultSwipeActions, type SwipeActions, type SwipeOutcome } from '../swipeActions';
import { useLiveData } from '../useLiveData';

const highlightDuration = 1_000;

interface CartData {
  readonly ready: boolean;
  readonly cart: ClientCart;
  readonly catalog: CatalogView;
  readonly members: ReadonlyMap<string, string>;
  readonly sort: CartSort;
  readonly actions: SwipeActions;
}

const emptyCartData: CartData = {
  ready: false,
  cart: new Map(),
  catalog: buildCatalogView([]),
  members: new Map(),
  sort: 'category',
  actions: defaultSwipeActions,
};

async function readCartData(): Promise<CartData> {
  const [cart, catalogRows, memberRows, sort, actions] = await Promise.all([
    readCart(),
    db.catalogOverrides.toArray(),
    db.members.toArray(),
    getSetting('cartSort'),
    readSwipeActions(),
  ]);

  return {
    ready: true,
    cart,
    catalog: buildCatalogView(catalogRows),
    members: new Map(memberRows.map((member) => [member.id, member.name])),
    sort: sort ?? 'category',
    actions,
  };
}

interface CartPageProps {
  readonly onGoToAdd: () => void;
}

export function CartPage({ onGoToAdd }: CartPageProps) {
  const cartData = useLiveData(readCartData, emptyCartData);
  const highlighted = useSyncExternalStore(subscribeHighlight, getHighlightItem);
  const pendingRemove = useSyncExternalStore(subscribePending, getPending);
  const [selected, setSelected] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [laterOpen, setLaterOpen] = useState(false);
  const [collapsedCategories, setCollapsedCategories] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [error, setError] = useState<string | null>(null);
  useBackLayer(selected !== null, () => setSelected(null));
  useBackLayer(confirming, () => setConfirming(false));

  const visibleCart = useMemo(
    () => cartWithoutPending(cartData.cart, pendingRemove),
    [cartData.cart, pendingRemove],
  );
  const arrangement = useMemo(
    () =>
      arrangeCart({
        cart: visibleCart,
        catalog: cartData.catalog,
        sort: cartData.sort,
      }),
    [cartData.catalog, cartData.sort, visibleCart],
  );
  const boughtCount = countState(visibleCart, 'bought');
  const shareLines = useMemo(
    () => neededShareLines(visibleCart, cartData.catalog),
    [visibleCart, cartData.catalog],
  );
  const highlightedInCart = highlighted !== null && cartData.ready && visibleCart.has(highlighted);

  useEffect(() => onRemoveError(() => setError(strings.errorGeneric)), []);

  useEffect(() => {
    if (!highlightedInCart || highlighted === null) {
      return;
    }
    const timer = setTimeout(clearHighlightItem, highlightDuration);
    return () => clearTimeout(timer);
  }, [highlighted, highlightedInCart]);

  useEffect(() => {
    if (boughtCount === 0) {
      setConfirming(false);
    }
  }, [boughtCount]);

  const allLines =
    arrangement.mode === 'sections'
      ? [...arrangement.groups.flatMap((group) => group.lines), ...arrangement.later]
      : [...arrangement.lines, ...arrangement.later];
  const selectedLine = allLines.find((line) => line.item.slug === selected) ?? null;

  async function runOp(action: () => Promise<void>): Promise<void> {
    try {
      await action();
      setError(null);
    } catch {
      setError(strings.errorGeneric);
    }
  }

  function changeSort(sort: CartSort): void {
    void writeSetting('cartSort', sort).catch(() => setError(strings.errorGeneric));
  }

  function toggleCategory(key: string): void {
    setCollapsedCategories((current) => {
      const next = new Set(current);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  }

  function swipeLine(line: CartLine, outcome: SwipeOutcome): void {
    if (outcome.kind === 'remove') {
      void requestRemove(line.item.slug, line.item.name);
      return;
    }
    void runOp(() => submitOp({ type: 'set_state', item: line.item.slug, state: outcome.state }));
  }

  function shareCart(): void {
    window.open(whatsappShareUrl(buildShareText(shareLines)), '_blank', 'noopener,noreferrer');
  }

  function finishTrip(): void {
    setConfirming(false);
    void runOp(async () => {
      await flushRemove();
      await submitOp({ type: 'finish_trip' });
    });
  }

  function renderLine(line: CartLine) {
    return (
      <div key={line.item.slug} data-flip-key={line.item.slug}>
        <Card
          line={line}
          actions={cartData.actions}
          highlighted={highlighted === line.item.slug}
          showCategoryDot={arrangement.mode === 'flat'}
          addedBy={contributorNames(line.entry.contributors, cartData.members)}
          onOpen={setSelected}
          onSwipe={(outcome) => swipeLine(line, outcome)}
        />
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col">
      {!cartData.ready ? (
        <p className="flex flex-1 items-center justify-center text-lg font-bold opacity-60">
          {strings.loading}
        </p>
      ) : visibleCart.size === 0 ? (
        <div className="flex flex-1 items-center justify-center px-4 py-6">
          <EmptyCart onGoToAdd={onGoToAdd} />
        </div>
      ) : (
        <>
          <div className="flex-1 px-4 pb-6 pt-3">
            <SortPicker value={cartData.sort} onChange={changeSort} />
            {error === null ? null : (
              <p
                role="alert"
                className="mt-3 text-base font-bold text-[#b3261e] dark:text-[#f2a19b]"
              >
                {error}
              </p>
            )}

            <div className="mt-4 flex flex-col gap-4">
              {arrangement.mode === 'sections' ? (
                arrangement.groups.map((group) => (
                  <Section
                    key={group.key}
                    title={group.title}
                    color={group.color}
                    meta={arabicCount(group.lines.length)}
                    collapsed={collapsedCategories.has(group.key)}
                    onToggle={() => toggleCategory(group.key)}
                  >
                    {group.lines.map(renderLine)}
                  </Section>
                ))
              ) : (
                <div className="flex flex-col gap-2.5">{arrangement.lines.map(renderLine)}</div>
              )}

              {arrangement.later.length === 0 ? null : (
                <Section
                  title={strings.cartLater}
                  color="#1c2a5e"
                  meta={arabicCount(arrangement.later.length)}
                  collapsed={!laterOpen}
                  onToggle={() => setLaterOpen((open) => !open)}
                >
                  {arrangement.later.map(renderLine)}
                </Section>
              )}
            </div>
          </div>

          <FinishBar
            confirming={confirming}
            boughtCount={boughtCount}
            neededCount={shareLines.length}
            onShare={shareCart}
            onStartConfirm={() => setConfirming(true)}
            onCancel={() => setConfirming(false)}
            onConfirm={finishTrip}
          />
        </>
      )}

      {selectedLine === null ? null : (
        <DetailSheet
          key={selectedLine.item.slug}
          line={selectedLine}
          members={cartData.members}
          onRemove={(slug) => {
            setSelected(null);
            void requestRemove(slug, selectedLine.item.name);
          }}
          onClose={() => setSelected(null)}
        />
      )}
    </div>
  );
}

interface SortPickerProps {
  readonly value: CartSort;
  readonly onChange: (sort: CartSort) => void;
}

const sortChoices: readonly { readonly id: CartSort; readonly label: string }[] = [
  { id: 'category', label: strings.sortCategory },
  { id: 'lastAdded', label: strings.sortLastAdded },
  { id: 'firstAdded', label: strings.sortFirstAdded },
  { id: 'az', label: strings.sortAz },
];

function SortPicker({ value, onChange }: SortPickerProps) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-sm font-bold opacity-70">{strings.sortLabel}</span>
      <div role="group" aria-label={strings.sortLabel} className="flex flex-wrap gap-2">
        {sortChoices.map((choice) => (
          <button
            key={choice.id}
            type="button"
            aria-pressed={choice.id === value}
            onClick={() => onChange(choice.id)}
            className={`min-h-12 rounded-full px-3.5 text-sm font-bold shadow-[0_1px_3px_rgba(28,42,94,0.15)] ${
              choice.id === value
                ? 'bg-[#b3261e] text-[#f7f1e3]'
                : 'bg-white text-[#1c2a5e] dark:bg-[#16204a] dark:text-[#f7f1e3]'
            }`}
          >
            {choice.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function EmptyCart({ onGoToAdd }: { readonly onGoToAdd: () => void }) {
  return (
    <div className="flex w-full max-w-sm flex-col items-center rounded-[28px] border-2 border-dashed border-[#1c2a5e]/30 bg-[#fffaf0] px-6 py-10 text-center dark:border-[#f7f1e3]/30 dark:bg-[#16204a]">
      <span aria-hidden="true" className="text-[64px] leading-none">
        🧺
      </span>
      <h2 className="mt-4 text-2xl font-black">{strings.cartEmptyTitle}</h2>
      <p className="mt-2 max-w-[28ch] text-base font-semibold opacity-80">
        {strings.cartEmptyBody}
      </p>
      <button
        type="button"
        onClick={onGoToAdd}
        className="mt-6 min-h-12 rounded-xl bg-[#b3261e] px-6 text-lg font-bold text-[#f7f1e3]"
      >
        {strings.cartEmptyCta}
      </button>
    </div>
  );
}

function countState(cart: ClientCart, state: CartLine['entry']['state']): number {
  let count = 0;
  for (const entry of cart.values()) {
    if (entry.state === state) {
      count += 1;
    }
  }
  return count;
}
