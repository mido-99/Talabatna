import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { CatalogCategory, CatalogItem } from '../../shared/catalog';
import type { Cart } from '../../shared/reducer';
import { strings } from '../../shared/strings';
import { ItemForm } from '../components/ItemForm';
import { failureName, withTimeout } from '../timeout';
import { Row } from '../components/Row';
import { Toast } from '../components/Toast';
import { db, readCart, subscribeLocalData, type CatalogRow, type PurchaseCountRow } from '../db';
import { frequentItems } from '../frequent';
import { cartWithoutPending, getPending, subscribePending } from '../pendingRemove';
import { requestPushPermissionOnce } from '../push';
import { arabicCount } from '../quantity';
import { createCatalogView, type CatalogView } from '../search';
import { addUnit, initialSteps } from '../stepper';
import { submitCatalogOp, submitOp } from '../sync';

const saveTimeout = 5_000;
const defaultColor = '#1c2a5e';

interface AddPageProps {
  readonly onShowCart: (item: string) => void;
}

interface ToastState {
  readonly id: number;
  readonly message: string;
  readonly item?: string;
}

interface CategoryGroup {
  readonly category: CatalogCategory;
  readonly items: readonly CatalogItem[];
}

export function AddPage({ onShowCart }: AddPageProps) {
  const [cart, setCart] = useState<Cart>(() => new Map());
  const [overrides, setOverrides] = useState<CatalogRow[]>([]);
  const [purchaseCounts, setPurchaseCounts] = useState<PurchaseCountRow[]>([]);
  const [query, setQuery] = useState('');
  const [toast, setToast] = useState<ToastState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [collapsedCategories, setCollapsedCategories] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const toastId = useRef(0);
  const [form, setForm] = useState<{
    readonly item: CatalogItem | null;
    readonly name: string;
  } | null>(null);
  const pendingRemove = useSyncExternalStore(subscribePending, getPending);
  const visibleCart = useMemo(() => cartWithoutPending(cart, pendingRemove), [cart, pendingRemove]);

  useEffect(() => {
    let cancelled = false;

    async function refresh(): Promise<void> {
      const [nextCart, nextOverrides, nextCounts] = await Promise.all([
        readCart(),
        db.catalogOverrides.toArray(),
        db.purchaseCounts.toArray(),
      ]);
      if (cancelled) {
        return;
      }
      setCart(nextCart);
      setOverrides(nextOverrides);
      setPurchaseCounts(nextCounts);
    }

    void refresh();
    const unsubscribe = subscribeLocalData(() => {
      void refresh();
    });
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  const view = useMemo(() => createCatalogView(overrides), [overrides]);
  const frequent = useMemo(() => frequentItems(purchaseCounts, view, 6), [purchaseCounts, view]);
  const groups = useMemo(() => groupByCategory(view), [view]);
  const results = useMemo(() => view.search(query), [view, query]);
  const colors = useMemo(
    () => new Map(view.categories.map((category) => [category.slug, category.color])),
    [view],
  );

  const dismissToast = useCallback(() => setToast(null), []);

  const addItem = useCallback(
    async (item: CatalogItem, steps: number): Promise<void> => {
      // The real Cart, not the one hiding a pending remove: submitOp reduces
      // against the real entry, and a Unit that differs from it drops the add.
      const unit = addUnit(cart, item.slug, item.unit);
      setError(null);
      try {
        await withTimeout(
          submitOp({ type: 'add', item: item.slug, unit, deltaSteps: steps }),
          saveTimeout,
        );
        toastId.current += 1;
        setToast({ id: toastId.current, message: strings.toastAdded, item: item.slug });
        void requestPushPermissionOnce();
      } catch (caught) {
        setError(`${strings.errorStorage} (${failureName(caught)})`);
      }
    },
    [cart],
  );

  function colorFor(item: CatalogItem): string {
    return colors.get(item.category) ?? defaultColor;
  }

  function addOneWholeUnit(item: CatalogItem): void {
    void addItem(item, initialSteps());
  }

  function toggleCategory(slug: string): void {
    setCollapsedCategories((current) => {
      const next = new Set(current);
      if (next.has(slug)) {
        next.delete(slug);
      } else {
        next.add(slug);
      }
      return next;
    });
  }

  let toastAction: { readonly label: string; readonly onClick: () => void } | undefined;
  if (toast !== null && toast.item !== undefined) {
    const item = toast.item;
    toastAction = {
      label: strings.toastShowCart,
      onClick: () => {
        onShowCart(item);
        setToast(null);
      },
    };
  }

  const searching = query.trim() !== '';

  return (
    <div className="flex flex-1 flex-col gap-5 p-4 pb-10">
      <input
        type="search"
        value={query}
        aria-label={strings.addSearch}
        placeholder={strings.addSearchPlaceholder}
        maxLength={80}
        onChange={(event) => setQuery(event.target.value)}
        className="min-h-12 w-full rounded-2xl border-2 border-[#1c2a5e]/20 bg-white px-4 py-3 text-lg dark:bg-[#16204a]"
      />

      <button
        type="button"
        onClick={() => setForm({ item: null, name: query.trim() })}
        className="min-h-12 w-full rounded-2xl border-2 border-dashed border-[#1c2a5e]/40 px-4 text-lg font-black dark:border-[#f7f1e3]/40"
      >
        <span aria-hidden="true">＋ </span>
        {strings.addNewItemTop}
      </button>

      {error !== null ? (
        <p role="alert" className="text-base font-bold text-[#b3261e] dark:text-[#f2a19b]">
          {error}
        </p>
      ) : null}

      {searching ? (
        <section aria-label={strings.addSearch} className="flex flex-col gap-2">
          {results.length === 0 ? (
            <div className="rounded-2xl border-2 border-dashed border-[#1c2a5e]/30 p-4 text-center dark:border-[#f7f1e3]/30">
              <p className="text-lg font-bold">{strings.addNoMatch}</p>
              <button
                type="button"
                onClick={() => setForm({ item: null, name: query.trim() })}
                className="mt-3 min-h-12 w-full rounded-xl bg-[#1c2a5e] px-4 text-lg font-black text-[#f7f1e3]"
              >
                {strings.addNewItem}
              </button>
            </div>
          ) : (
            <ul className="flex flex-col gap-2">
              {results.map((item) => {
                const unit = addUnit(visibleCart, item.slug, item.unit);
                return (
                  <Row
                    key={`${item.slug}:${unit}`}
                    item={item}
                    color={colorFor(item)}
                    cart={visibleCart}
                    onAdd={(steps) => void addItem(item, steps)}
                    onEdit={() => setForm({ item, name: '' })}
                  />
                );
              })}
            </ul>
          )}
        </section>
      ) : (
        <>
          {frequent.length === 0 ? null : (
            <section aria-labelledby="frequent-heading" className="flex flex-col gap-3">
              <h2 id="frequent-heading" className="text-xl font-black">
                {strings.addFrequent}
              </h2>
              <ul className="flex flex-wrap gap-2">
                {frequent.map((item) => (
                  <li key={item.slug}>
                    <button
                      type="button"
                      aria-label={`${strings.addAction} ${item.name}`}
                      onClick={() => addOneWholeUnit(item)}
                      className="flex min-h-12 items-center gap-2 rounded-full border-2 border-dashed bg-white px-4 text-base font-bold dark:bg-[#16204a]"
                      style={{ borderColor: colorFor(item) }}
                    >
                      <span aria-hidden="true" className="text-2xl leading-none">
                        {item.emoji}
                      </span>
                      {item.name}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {groups.map(({ category, items }) => (
            <section
              key={category.slug}
              aria-labelledby={`category-${category.slug}`}
              className="flex flex-col gap-2"
            >
              <h2 id={`category-${category.slug}`} className="text-xl font-black">
                <button
                  type="button"
                  aria-expanded={!collapsedCategories.has(category.slug)}
                  onClick={() => toggleCategory(category.slug)}
                  className="flex min-h-12 w-full items-center gap-2 text-start"
                >
                  <span
                    aria-hidden="true"
                    className="h-3 w-8 rounded-full"
                    style={{ backgroundColor: category.color }}
                  />
                  {category.name}
                  <span className="rounded-full bg-[#fffaf0] px-2.5 py-1 text-sm font-black text-[#1c2a5e]">
                    {arabicCount(items.length)}
                  </span>
                  <span
                    aria-hidden="true"
                    className={`ms-auto text-xl leading-none transition-transform motion-reduce:transition-none ${
                      collapsedCategories.has(category.slug) ? 'rotate-90' : ''
                    }`}
                  >
                    ▾
                  </span>
                </button>
              </h2>
              {collapsedCategories.has(category.slug) ? null : (
                <ul className="flex flex-col gap-2">
                  {items.map((item) => {
                    const unit = addUnit(visibleCart, item.slug, item.unit);
                    return (
                      <Row
                        key={`${item.slug}:${unit}`}
                        item={item}
                        color={category.color}
                        cart={visibleCart}
                        onAdd={(steps) => void addItem(item, steps)}
                        onEdit={() => setForm({ item, name: '' })}
                      />
                    );
                  })}
                </ul>
              )}
            </section>
          ))}
        </>
      )}

      {form === null ? null : (
        <ItemForm
          item={form.item}
          initialName={form.name}
          categories={view.categories}
          onClose={() => setForm(null)}
          onSave={submitCatalogOp}
          onSaved={(message) => {
            toastId.current += 1;
            setToast({ id: toastId.current, message });
          }}
        />
      )}

      {toast === null ? null : (
        <Toast
          key={toast.id}
          message={toast.message}
          action={toastAction}
          onDismiss={dismissToast}
        />
      )}
    </div>
  );
}

function groupByCategory(view: CatalogView): CategoryGroup[] {
  const byCategory = new Map<string, CatalogItem[]>();
  for (const item of view.items) {
    const list = byCategory.get(item.category);
    if (list === undefined) {
      byCategory.set(item.category, [item]);
    } else {
      list.push(item);
    }
  }

  return view.categories
    .map((category) => ({ category, items: byCategory.get(category.slug) ?? [] }))
    .filter((group) => group.items.length > 0);
}
