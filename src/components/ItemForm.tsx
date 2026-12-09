import { type FormEvent, type ReactNode, useState } from 'react';
import type { CatalogCategory, CatalogItem } from '../../shared/catalog';
import { isSingleEmoji } from '../../shared/catalog';
import { strings } from '../../shared/strings';
import { maxSteps, qtyToDisplay, units, type UnitId } from '../../shared/units';
import { errorText } from '../api';
import type { CatalogOpDraft } from '../sync';
import { initialSteps, stepQuantity } from '../stepper';
import { useBackLayer } from '../useBackLayer';
import { BackIcon } from './Icon';

const defaultEmoji = '🛒';
const defaultUnit: UnitId = 'count';

interface ItemFormProps {
  /** `null` creates a new item; an item edits it for the whole Family. */
  readonly item: CatalogItem | null;
  readonly initialName: string;
  readonly categories: readonly CatalogCategory[];
  readonly onClose: () => void;
  readonly onSave: (draft: CatalogOpDraft) => Promise<void>;
  /** Called after a save, with the text the page shows in its popup. */
  readonly onSaved: (message: string) => void;
}

export function ItemForm({
  item,
  initialName,
  categories,
  onClose,
  onSave,
  onSaved,
}: ItemFormProps) {
  const [name, setName] = useState(item?.name ?? initialName);
  const [emoji, setEmoji] = useState(item?.emoji ?? '');
  const [category, setCategory] = useState(
    item?.category ??
      categories.find((option) => option.slug === 'other')?.slug ??
      categories[0]?.slug ??
      '',
  );
  const [unit, setUnit] = useState<UnitId>(item?.unit ?? defaultUnit);
  const [steps, setSteps] = useState(initialSteps);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useBackLayer(true, onClose);

  const creating = item === null;

  function validate(): { name: string; emoji: string } | null {
    const trimmed = name.trim();
    const chosenEmoji = emoji.trim() === '' ? defaultEmoji : emoji.trim();
    if (trimmed === '') {
      setError(strings.settingsCatalogNameInvalid);
      return null;
    }
    if (!isSingleEmoji(chosenEmoji)) {
      setError(strings.settingsCatalogEmojiInvalid);
      return null;
    }
    setError(null);
    return { name: trimmed, emoji: chosenEmoji };
  }

  async function save(withQuantity: boolean): Promise<void> {
    const valid = validate();
    if (valid === null) {
      return;
    }
    setBusy(true);
    try {
      const draft: CatalogOpDraft =
        item === null
          ? {
              type: 'catalog_add',
              ...valid,
              category,
              unit,
              ...(withQuantity ? { qtySteps: steps } : {}),
            }
          : { type: 'catalog_edit', item: item.slug, ...valid, category, unit };
      await onSave(draft);
      onSaved(strings.addCreated);
      onClose();
    } catch (caught) {
      setError(errorText(caught));
      setAsking(false);
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (!creating) {
      void save(false);
      return;
    }
    if (validate() !== null) {
      setAsking(true);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={creating ? strings.itemFormNewTitle : strings.itemFormEditTitle}
      className="fixed inset-0 z-40 flex flex-col bg-[#f7f1e3] text-[#1c2a5e] dark:bg-[#101733] dark:text-[#f7f1e3]"
    >
      <header className="flex shrink-0 items-center justify-between gap-3 bg-[#1c2a5e] px-4 py-4 text-[#f7f1e3]">
        <h1 className="text-2xl font-black">
          {creating ? strings.itemFormNewTitle : strings.itemFormEditTitle}
        </h1>
        <button
          type="button"
          aria-label={strings.close}
          onClick={onClose}
          className="flex min-h-12 min-w-12 shrink-0 items-center justify-center rounded-full bg-white/10 active:bg-white/20"
        >
          <BackIcon />
        </button>
      </header>

      <form onSubmit={submit} className="flex-1 overflow-y-auto px-4 py-5">
        <div className="mx-auto flex w-full max-w-md flex-col gap-4 pb-10">
          <Field label={strings.settingsCatalogName}>
            <input
              value={name}
              maxLength={80}
              onChange={(event) => setName(event.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label={strings.itemFormEmojiOptional}>
            <input
              value={emoji}
              placeholder={defaultEmoji}
              maxLength={16}
              onChange={(event) => setEmoji(event.target.value)}
              className={`${inputClass} text-2xl`}
            />
          </Field>
          <Field label={strings.settingsCatalogCategory}>
            <select
              value={category}
              onChange={(event) => setCategory(event.target.value)}
              className={inputClass}
            >
              {categories.map((option) => (
                <option key={option.slug} value={option.slug}>
                  {option.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label={strings.settingsCatalogUnit}>
            <select
              value={unit}
              onChange={(event) => setUnit(event.target.value as UnitId)}
              className={inputClass}
            >
              {units.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </Field>

          {creating ? (
            <div className="flex flex-col gap-1 text-sm font-bold">
              <span>{strings.itemFormQuantity}</span>
              <div
                role="group"
                aria-label={strings.itemFormQuantity}
                className="flex items-center gap-1"
              >
                <button
                  type="button"
                  aria-label={strings.addLess}
                  disabled={steps <= 1}
                  onClick={() => setSteps((current) => stepQuantity(current, -1))}
                  className={stepButtonClass}
                >
                  −
                </button>
                <output className="min-w-24 whitespace-nowrap text-center text-base font-bold">
                  {qtyToDisplay(steps)} {units.find((option) => option.id === unit)?.label}
                </output>
                <button
                  type="button"
                  aria-label={strings.addMore}
                  disabled={steps >= maxSteps}
                  onClick={() => setSteps((current) => stepQuantity(current, 1))}
                  className={stepButtonClass}
                >
                  +
                </button>
              </div>
            </div>
          ) : null}

          {error === null ? null : (
            <p role="alert" className="text-base font-bold text-[#b3261e] dark:text-[#f2a19b]">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="min-h-12 rounded-xl bg-[#b3261e] px-4 text-lg font-black text-[#f7f1e3] disabled:opacity-50"
          >
            {strings.itemFormSave}
          </button>
        </div>
      </form>

      {asking ? (
        <div
          role="alertdialog"
          aria-label={strings.itemFormAskTitle}
          className="fixed inset-0 z-50 flex items-end bg-black/50 p-4"
        >
          <div className="w-full rounded-2xl bg-[#f7f1e3] p-4 text-[#1c2a5e] dark:bg-[#16204a] dark:text-[#f7f1e3]">
            <p className="text-xl font-black">{strings.itemFormAskTitle}</p>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void save(true)}
                className="min-h-12 rounded-xl bg-[#1f7a4d] px-4 text-base font-black text-[#f7f1e3] disabled:opacity-50"
              >
                {strings.itemFormAskYes}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void save(false)}
                className="min-h-12 rounded-xl bg-white px-4 text-base font-bold dark:bg-[#101733]"
              >
                {strings.itemFormAskLater}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

const inputClass =
  'min-h-12 w-full rounded-xl border-2 border-[#2f6fd6]/25 bg-white px-3 text-base dark:bg-[#101733]';
const stepButtonClass =
  'flex min-h-12 min-w-12 items-center justify-center rounded-xl bg-[#1c2a5e]/10 text-2xl font-black disabled:opacity-40 dark:bg-white/10';

function Field({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-sm font-bold">
      <span>{label}</span>
      {children}
    </label>
  );
}
