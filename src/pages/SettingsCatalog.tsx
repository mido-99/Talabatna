import { type FormEvent, type ReactNode, useMemo, useState } from 'react';
import { isSingleEmoji } from '../../shared/catalog';
import { fold } from '../../shared/fold';
import { strings } from '../../shared/strings';
import { units, type UnitId } from '../../shared/units';
import { errorText } from '../api';
import type { CatalogView, CategoryView, ItemView } from '../catalogView';
import { readableInk } from '../ink';
import { arabicCount } from '../quantity';
import type { CatalogOpDraft } from '../sync';

const categoryColors = [
  '#1f7a4d',
  '#e8730c',
  '#2f6fd6',
  '#b3261e',
  '#c99a06',
  '#0f7c78',
  '#6b3fa0',
  '#1c2a5e',
] as const;

type CategoryColor = (typeof categoryColors)[number];

const categoryColorNames: Record<CategoryColor, string> = {
  '#1f7a4d': strings.settingsColorGreen,
  '#e8730c': strings.settingsColorOrange,
  '#2f6fd6': strings.settingsColorBlue,
  '#b3261e': strings.settingsColorRed,
  '#c99a06': strings.settingsColorGold,
  '#0f7c78': strings.settingsColorTeal,
  '#6b3fa0': strings.settingsColorPurple,
  '#1c2a5e': strings.settingsColorIndigo,
};

interface Status {
  readonly message: string;
  readonly error: boolean;
}

interface CatalogManagerProps {
  readonly view: CatalogView;
  readonly onOp: (draft: CatalogOpDraft) => Promise<void>;
}

/**
 * Catalog maintenance: edit a Catalog item through `catalog_edit`, hide and restore it, and add or edit a Category.
 * Every change is a queued op, so the row appears with its new values after the next snapshot.
 */
export function CatalogManager({ view, onOp }: CatalogManagerProps) {
  const [query, setQuery] = useState('');
  const [editingItem, setEditingItem] = useState<string | null>(null);
  const [editingCategory, setEditingCategory] = useState<string | 'new' | null>(null);
  const [status, setStatus] = useState<Status | null>(null);

  const categoriesBySlug = useMemo(
    () => new Map(view.categories.map((category) => [category.slug, category])),
    [view.categories],
  );
  const items = useMemo(() => {
    const sortOrder = new Map(
      view.categories.map((category) => [category.slug, category.sortOrder]),
    );
    return [...view.items.values()].sort(
      (first, second) =>
        (sortOrder.get(first.categorySlug) ?? 0) - (sortOrder.get(second.categorySlug) ?? 0) ||
        first.name.localeCompare(second.name, 'ar'),
    );
  }, [view]);

  const needle = fold(query.trim());
  const visible = items.filter((item) => !item.hidden && matches(item, needle));
  const hidden = items.filter((item) => item.hidden && matches(item, needle));
  const hiddenCount = items.filter((item) => item.hidden).length;

  async function runOp(draft: CatalogOpDraft): Promise<void> {
    await onOp(draft);
    setStatus({ message: strings.settingsCatalogQueued, error: false });
  }

  async function hideItem(slug: string): Promise<void> {
    try {
      await runOp({ type: 'catalog_hide', item: slug });
      setEditingItem(null);
    } catch (caught) {
      setStatus({ message: errorText(caught), error: true });
    }
  }

  async function restoreItem(slug: string): Promise<void> {
    try {
      await runOp({ type: 'catalog_restore', item: slug });
    } catch (caught) {
      setStatus({ message: errorText(caught), error: true });
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <input
        type="search"
        value={query}
        aria-label={strings.settingsCatalogSearch}
        placeholder={strings.settingsCatalogSearch}
        maxLength={80}
        onChange={(event) => setQuery(event.target.value)}
        className="min-h-12 w-full rounded-2xl border-2 border-[#2f6fd6]/25 bg-white px-4 py-3 text-lg dark:bg-[#101733]"
      />

      {status === null ? null : (
        <p
          role={status.error ? 'alert' : 'status'}
          className={`rounded-xl px-3 py-2 text-sm font-bold ${
            status.error
              ? 'bg-[#b3261e]/10 text-[#b3261e] dark:text-[#f2a19b]'
              : 'bg-[#1f7a4d]/10 text-[#1f7a4d] dark:text-[#7dd3a8]'
          }`}
        >
          {status.message}
        </p>
      )}

      <CatalogGroup title={`${strings.settingsCatalogItems} (${arabicCount(visible.length)})`}>
        {visible.length === 0 ? <EmptyRow message={strings.settingsCatalogNoMatch} /> : null}
        {visible.map((item) => (
          <li
            key={item.slug}
            className="rounded-xl border-2 border-dashed border-[#2f6fd6]/35 bg-white p-3 dark:bg-[#16204a]"
          >
            <div className="flex min-h-12 items-center gap-3">
              <span aria-hidden="true" className="text-2xl leading-none">
                {item.emoji}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-base font-bold">{item.name}</p>
                <p className="truncate text-sm font-semibold opacity-70">
                  {categoriesBySlug.get(item.categorySlug)?.name ?? ''} ·{' '}
                  {unitLabel(item.defaultUnit)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingItem(editingItem === item.slug ? null : item.slug)}
                className="min-h-12 rounded-xl border-2 border-[#2f6fd6] px-3 text-sm font-bold text-[#2f6fd6] dark:border-[#8fb4f0] dark:text-[#8fb4f0]"
              >
                {strings.settingsEdit}
              </button>
              <button
                type="button"
                onClick={() => void hideItem(item.slug)}
                className="min-h-12 rounded-xl border-2 border-[#b3261e] px-3 text-sm font-bold text-[#b3261e] dark:border-[#f2a19b] dark:text-[#f2a19b]"
              >
                {strings.settingsCatalogHide}
              </button>
            </div>
            {editingItem === item.slug ? (
              <ItemEditor
                key={item.slug}
                item={item}
                categories={view.categories}
                onCancel={() => setEditingItem(null)}
                onSave={async (draft) => {
                  await runOp(draft);
                  setEditingItem(null);
                }}
              />
            ) : null}
          </li>
        ))}
      </CatalogGroup>

      <CatalogGroup
        title={`${strings.settingsCatalogCategories} (${arabicCount(view.categories.length)})`}
      >
        {view.categories.map((category) => (
          <li
            key={category.slug}
            className="rounded-xl border-2 border-dashed border-[#2f6fd6]/35 bg-white p-3 dark:bg-[#16204a]"
          >
            <div className="flex min-h-12 items-center gap-3">
              <span
                aria-hidden="true"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-xl leading-none"
                style={{ backgroundColor: category.color, color: readableInk(category.color) }}
              >
                🏷️
              </span>
              <span className="min-w-0 flex-1 truncate text-base font-bold">{category.name}</span>
              <button
                type="button"
                onClick={() =>
                  setEditingCategory(editingCategory === category.slug ? null : category.slug)
                }
                className="min-h-12 rounded-xl border-2 border-[#2f6fd6] px-3 text-sm font-bold text-[#2f6fd6] dark:border-[#8fb4f0] dark:text-[#8fb4f0]"
              >
                {strings.settingsEdit}
              </button>
            </div>
            {editingCategory === category.slug ? (
              <CategoryEditor
                key={category.slug}
                category={category}
                onCancel={() => setEditingCategory(null)}
                onSave={async (draft) => {
                  await runOp(draft);
                  setEditingCategory(null);
                }}
              />
            ) : null}
          </li>
        ))}
        {editingCategory === 'new' ? (
          <li className="rounded-xl border-2 border-dashed border-[#2f6fd6]/35 bg-white p-3 dark:bg-[#16204a]">
            <CategoryEditor
              key="new"
              category={null}
              onCancel={() => setEditingCategory(null)}
              onSave={async (draft) => {
                await runOp(draft);
                setEditingCategory(null);
              }}
            />
          </li>
        ) : (
          <li>
            <button
              type="button"
              onClick={() => setEditingCategory('new')}
              className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-[#2f6fd6] px-4 text-base font-bold text-[#2f6fd6] dark:border-[#8fb4f0] dark:text-[#8fb4f0]"
            >
              <span
                aria-hidden="true"
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#2f6fd6]/15 text-lg leading-none"
              >
                ➕
              </span>
              {strings.settingsCatalogAddCategory}
            </button>
          </li>
        )}
      </CatalogGroup>

      <CatalogGroup title={`${strings.settingsCatalogHidden} (${arabicCount(hiddenCount)})`}>
        {hiddenCount === 0 ? (
          <EmptyRow message={strings.settingsCatalogHiddenEmpty} />
        ) : hidden.length === 0 ? (
          <EmptyRow message={strings.settingsCatalogNoMatch} />
        ) : null}
        {hidden.map((item) => (
          <li
            key={item.slug}
            className="flex min-h-12 flex-wrap items-center gap-3 rounded-xl bg-[#1c2a5e]/5 px-3 py-2 dark:bg-white/5"
          >
            <span aria-hidden="true" className="text-2xl leading-none">
              {item.emoji}
            </span>
            <span className="min-w-0 flex-1 truncate text-base font-bold">{item.name}</span>
            <button
              type="button"
              onClick={() => void restoreItem(item.slug)}
              className="min-h-12 rounded-xl bg-[#1f7a4d] px-4 text-sm font-black text-[#f7f1e3]"
            >
              {strings.settingsCatalogRestore}
            </button>
          </li>
        ))}
      </CatalogGroup>
    </div>
  );
}

function CatalogGroup({
  title,
  children,
}: {
  readonly title: string;
  readonly children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-lg font-black">{title}</h3>
      <ul className="flex flex-col gap-2">{children}</ul>
    </section>
  );
}

function EmptyRow({ message }: { readonly message: string }) {
  return (
    <li className="rounded-xl border-2 border-dashed border-[#1c2a5e]/20 px-3 py-4 text-center text-sm font-bold opacity-70 dark:border-[#f7f1e3]/20">
      {message}
    </li>
  );
}

function matches(item: ItemView, needle: string): boolean {
  if (needle === '') {
    return true;
  }
  return (
    fold(item.name).includes(needle) || item.aliases.some((alias) => fold(alias).includes(needle))
  );
}

function unitLabel(unit: UnitId): string {
  return units.find((candidate) => candidate.id === unit)?.label ?? '';
}

interface ItemEditorProps {
  readonly item: ItemView;
  readonly categories: readonly CategoryView[];
  readonly onCancel: () => void;
  readonly onSave: (draft: CatalogOpDraft) => Promise<void>;
}

function ItemEditor({ item, categories, onCancel, onSave }: ItemEditorProps) {
  const [name, setName] = useState(item.name);
  const [emoji, setEmoji] = useState(item.emoji);
  const [category, setCategory] = useState(item.categorySlug);
  const [unit, setUnit] = useState<UnitId>(item.defaultUnit);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const trimmed = name.trim();
    if (trimmed === '') {
      setError(strings.settingsCatalogNameInvalid);
      return;
    }
    if (!isSingleEmoji(emoji)) {
      setError(strings.settingsCatalogEmojiInvalid);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onSave({
        type: 'catalog_edit',
        item: item.slug,
        name: trimmed,
        emoji,
        category,
        unit,
      });
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={(event) => void submit(event)}
      className="mt-3 flex flex-col gap-3 border-t-2 border-dashed border-[#2f6fd6]/35 pt-3"
    >
      <EditorField label={strings.settingsCatalogName}>
        <input
          value={name}
          maxLength={80}
          onChange={(event) => setName(event.target.value)}
          className="min-h-12 w-full rounded-xl border-2 border-[#2f6fd6]/25 bg-white px-3 text-base dark:bg-[#101733]"
        />
      </EditorField>
      <EditorField label={strings.settingsCatalogEmoji}>
        <input
          value={emoji}
          maxLength={16}
          onChange={(event) => setEmoji(event.target.value)}
          className="min-h-12 w-full rounded-xl border-2 border-[#2f6fd6]/25 bg-white px-3 text-2xl dark:bg-[#101733]"
        />
      </EditorField>
      <EditorField label={strings.settingsCatalogCategory}>
        <select
          value={category}
          onChange={(event) => setCategory(event.target.value)}
          className="min-h-12 w-full rounded-xl border-2 border-[#2f6fd6]/25 bg-white px-3 text-base dark:bg-[#101733]"
        >
          {categories.map((option) => (
            <option key={option.slug} value={option.slug}>
              {option.name}
            </option>
          ))}
        </select>
      </EditorField>
      <EditorField label={strings.settingsCatalogUnit}>
        <select
          value={unit}
          onChange={(event) => setUnit(event.target.value as UnitId)}
          className="min-h-12 w-full rounded-xl border-2 border-[#2f6fd6]/25 bg-white px-3 text-base dark:bg-[#101733]"
        >
          {units.map((option) => (
            <option key={option.id} value={option.id}>
              {option.label}
            </option>
          ))}
        </select>
      </EditorField>
      <EditorError message={error} />
      <EditorActions busy={busy} onCancel={onCancel} />
    </form>
  );
}

interface CategoryEditorProps {
  readonly category: CategoryView | null;
  readonly onCancel: () => void;
  readonly onSave: (draft: CatalogOpDraft) => Promise<void>;
}

function CategoryEditor({ category, onCancel, onSave }: CategoryEditorProps) {
  const initialColor = category === null ? undefined : category.color;
  const extraColor =
    initialColor !== undefined && !isCategoryColor(initialColor) ? initialColor : null;
  const swatches: readonly string[] =
    extraColor === null ? categoryColors : [...categoryColors, extraColor];
  const [name, setName] = useState(category?.name ?? '');
  const [color, setColor] = useState<string>(initialColor ?? categoryColors[0]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const trimmed = name.trim();
    if (trimmed === '') {
      setError(strings.settingsCatalogCategoryInvalid);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onSave(
        category === null
          ? { type: 'category_add', name: trimmed, color }
          : { type: 'category_edit', category: category.slug, name: trimmed, color },
      );
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={(event) => void submit(event)}
      className={`flex flex-col gap-3 ${category === null ? '' : 'mt-3 border-t-2 border-dashed border-[#2f6fd6]/35 pt-3'}`}
    >
      <EditorField label={strings.settingsCatalogName}>
        <input
          value={name}
          maxLength={80}
          onChange={(event) => setName(event.target.value)}
          className="min-h-12 w-full rounded-xl border-2 border-[#2f6fd6]/25 bg-white px-3 text-base dark:bg-[#101733]"
        />
      </EditorField>
      <fieldset>
        <legend className="text-sm font-bold">{strings.settingsCatalogColor}</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {swatches.map((option) => (
            <button
              key={option}
              type="button"
              aria-label={swatchName(option)}
              aria-pressed={option === color}
              onClick={() => setColor(option)}
              className={`flex h-12 w-12 items-center justify-center rounded-xl text-lg font-black ${
                option === color ? 'ring-4 ring-[#1c2a5e] dark:ring-[#f7f1e3]' : ''
              }`}
              style={{
                backgroundColor: option,
                color: readableInk(option),
              }}
            >
              {option === color ? '✓' : ''}
            </button>
          ))}
        </div>
      </fieldset>
      <EditorError message={error} />
      <EditorActions busy={busy} onCancel={onCancel} />
    </form>
  );
}

function isCategoryColor(color: string | undefined): color is CategoryColor {
  return color !== undefined && (categoryColors as readonly string[]).includes(color);
}

function swatchName(color: string): string {
  return isCategoryColor(color)
    ? categoryColorNames[color]
    : `${strings.settingsCatalogColor} ${color}`;
}

function EditorField({
  label,
  children,
}: {
  readonly label: string;
  readonly children: ReactNode;
}) {
  return (
    <label className="flex flex-col gap-1 text-sm font-bold">
      <span>{label}</span>
      {children}
    </label>
  );
}

function EditorError({ message }: { readonly message: string | null }) {
  if (message === null) {
    return null;
  }
  return (
    <p role="alert" className="text-sm font-bold text-[#b3261e] dark:text-[#f2a19b]">
      {message}
    </p>
  );
}

function EditorActions({
  busy,
  onCancel,
}: {
  readonly busy: boolean;
  readonly onCancel: () => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-2">
      <button
        type="button"
        onClick={onCancel}
        className="min-h-12 rounded-xl bg-white px-4 text-base font-bold dark:bg-[#101733]"
      >
        {strings.settingsCancel}
      </button>
      <button
        type="submit"
        disabled={busy}
        className="min-h-12 rounded-xl bg-[#1c2a5e] px-4 text-base font-bold text-[#f7f1e3] disabled:opacity-50 dark:bg-[#2f3f7a]"
      >
        {strings.settingsSave}
      </button>
    </div>
  );
}
