import { useEffect, useRef, useState } from 'react';
import type { CartState } from '../../shared/ops';
import { strings } from '../../shared/strings';
import { maxSteps, units, type UnitId } from '../../shared/units';
import { quantityLabel } from '../quantity';
import { readableInk } from '../ink';
import { contributorNames } from '../members';
import type { CartLine } from '../sort';
import { submitOp } from '../sync';

const maxNoteLength = 200;

const seenAtFormatter = new Intl.DateTimeFormat('ar-EG', {
  dateStyle: 'short',
  timeStyle: 'short',
});

const focusableSelector =
  'button:not([disabled]), textarea:not([disabled]), input:not([disabled]), ' +
  'select:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';

interface DetailSheetProps {
  readonly line: CartLine;
  readonly members: ReadonlyMap<string, string>;
  readonly addedAt: number | undefined;
  readonly onClose: () => void;
}

export function DetailSheet({ line, members, addedAt, onClose }: DetailSheetProps) {
  const { entry, item, category } = line;
  const [note, setNote] = useState(entry.note);
  const committedNote = useRef(entry.note);
  const noteFocused = useRef(false);
  const noteSaving = useRef(false);
  const previousEntryNote = useRef(entry.note);
  const [error, setError] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialog = dialogRef.current;
    closeRef.current?.focus();

    function handleKey(event: KeyboardEvent): void {
      if (event.key === 'Escape') {
        onCloseRef.current();
        return;
      }
      if (event.key === 'Tab' && dialog !== null) {
        trapTab(event, dialog);
      }
    }

    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('keydown', handleKey);
      if (previous !== null && previous.isConnected) {
        previous.focus();
      }
    };
  }, []);

  useEffect(() => {
    if (previousEntryNote.current === entry.note) {
      return;
    }
    previousEntryNote.current = entry.note;
    if (noteFocused.current) {
      return;
    }
    committedNote.current = entry.note;
    setNote(entry.note);
  }, [entry.note]);

  async function submitAction(action: () => Promise<void>): Promise<boolean> {
    try {
      await action();
      setError(null);
      return true;
    } catch {
      setError(strings.errorGeneric);
      return false;
    }
  }

  function changeState(state: CartState): void {
    if (entry.state === state) {
      return;
    }
    void submitAction(() => submitOp({ type: 'set_state', item: item.slug, state }));
  }

  function changeQuantity(deltaSteps: number): void {
    void submitAction(() =>
      submitOp({ type: 'add', item: item.slug, unit: entry.unit, deltaSteps }),
    );
  }

  async function commitNote(): Promise<void> {
    const trimmed = note.trim();
    if (trimmed === committedNote.current || noteSaving.current) {
      return;
    }
    noteSaving.current = true;
    const sent = await submitAction(() =>
      submitOp({ type: 'set_note', item: item.slug, note: trimmed }),
    );
    noteSaving.current = false;
    if (!sent) {
      return;
    }
    committedNote.current = trimmed;
    setNote((current) => (current.trim() === trimmed ? trimmed : current));
  }

  function changeUnit(unit: UnitId): void {
    if (unit === entry.unit) {
      return;
    }
    void submitAction(() => submitOp({ type: 'set_unit', item: item.slug, unit }));
  }

  function removeItem(): void {
    void submitAction(async () => {
      await submitOp({ type: 'remove', item: item.slug });
      onCloseRef.current();
    });
  }

  const contributorNamesText = contributorNames(entry.contributors, members);

  return (
    <div onClick={onClose} className="fixed inset-0 z-50 flex items-end bg-black/50">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={item.name}
        onClick={(event) => event.stopPropagation()}
        className="max-h-[88dvh] w-full overflow-y-auto rounded-t-3xl bg-[#f7f1e3] p-5 pb-8 text-[#1c2a5e] dark:bg-[#16204a] dark:text-[#f7f1e3]"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span aria-hidden="true" className="text-[44px] leading-none">
              {item.emoji}
            </span>
            <div className="min-w-0">
              <h2 className="text-2xl font-black leading-tight">{item.name}</h2>
              <p
                className="mt-1 inline-block rounded-full px-3 py-1 text-base font-black"
                style={{ backgroundColor: category.color, color: readableInk(category.color) }}
              >
                {quantityLabel(entry.unit, entry.qtySteps)}
              </p>
            </div>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            className="min-h-12 shrink-0 rounded-full bg-white px-4 text-base font-bold dark:bg-[#101733]"
          >
            {strings.detailClose}
          </button>
        </div>

        <div className="mt-5 grid grid-cols-3 gap-2">
          <StateButton
            active={entry.state === 'bought'}
            label={strings.detailBought}
            onClick={() => changeState('bought')}
          />
          <StateButton
            active={entry.state === 'later'}
            label={strings.detailLater}
            onClick={() => changeState('later')}
          />
          <button
            type="button"
            onClick={removeItem}
            className="min-h-12 rounded-xl border-2 border-[#b3261e] px-2 text-base font-bold text-[#b3261e] dark:border-[#f2a19b] dark:text-[#f2a19b]"
          >
            {strings.detailDelete}
          </button>
        </div>
        {entry.state === 'needed' ? null : (
          <button
            type="button"
            onClick={() => changeState('needed')}
            className="mt-2 min-h-12 w-full rounded-xl border-2 border-[#1c2a5e] px-4 text-base font-bold dark:border-[#f7f1e3]"
          >
            {strings.detailNeeded}
          </button>
        )}

        <section className="mt-5">
          <h3 className="text-base font-black">{strings.detailQuantity}</h3>
          <div className="mt-2 flex items-center gap-3">
            <button
              type="button"
              aria-label={strings.detailDecrease}
              disabled={entry.qtySteps <= 1}
              onClick={() => changeQuantity(-1)}
              className="min-h-12 min-w-12 rounded-xl bg-white text-2xl font-black disabled:opacity-40 dark:bg-[#101733]"
            >
              −
            </button>
            <span className="min-w-24 flex-1 rounded-xl bg-white px-3 py-2 text-center text-lg font-black dark:bg-[#101733]">
              {quantityLabel(entry.unit, entry.qtySteps)}
            </span>
            <button
              type="button"
              aria-label={strings.detailIncrease}
              disabled={entry.qtySteps >= maxSteps(entry.unit)}
              onClick={() => changeQuantity(1)}
              className="min-h-12 min-w-12 rounded-xl bg-white text-2xl font-black disabled:opacity-40 dark:bg-[#101733]"
            >
              +
            </button>
          </div>
        </section>

        <section className="mt-5">
          <h3 className="text-base font-black">{strings.detailUnit}</h3>
          <div role="group" aria-label={strings.detailUnit} className="mt-2 flex flex-wrap gap-2">
            {units.map((unit) => (
              <button
                key={unit.id}
                type="button"
                aria-pressed={unit.id === entry.unit}
                onClick={() => changeUnit(unit.id)}
                className={`min-h-12 rounded-full px-4 text-base font-bold ${
                  unit.id === entry.unit
                    ? 'bg-[#b3261e] text-[#f7f1e3]'
                    : 'bg-white dark:bg-[#101733]'
                }`}
              >
                {unit.label}
              </button>
            ))}
          </div>
          <p className="mt-1 text-sm font-semibold opacity-75">{strings.detailUnitReset}</p>
        </section>

        <section className="mt-5">
          <label className="block text-base font-black" htmlFor="cart-note">
            {strings.detailNote}
          </label>
          <textarea
            id="cart-note"
            rows={2}
            maxLength={maxNoteLength}
            value={note}
            placeholder={strings.detailNotePlaceholder}
            onChange={(event) => setNote(event.target.value)}
            onFocus={() => {
              noteFocused.current = true;
            }}
            onBlur={() => {
              noteFocused.current = false;
              void commitNote();
            }}
            className="mt-2 w-full rounded-xl border-2 border-[#1c2a5e]/20 bg-white px-3 py-2 text-base font-semibold dark:border-[#f7f1e3]/25 dark:bg-[#101733]"
          />
          <button
            type="button"
            onClick={() => void commitNote()}
            className="mt-2 min-h-12 w-full rounded-xl bg-[#1c2a5e] px-4 text-base font-bold text-[#f7f1e3] dark:bg-[#2f3f7a]"
          >
            {strings.detailSaveNote}
          </button>
        </section>

        <section className="mt-5">
          <h3 className="text-base font-black">{strings.detailContributors}</h3>
          <p className="mt-1 text-base font-semibold">
            {contributorNamesText === '' ? strings.detailNoContributors : contributorNamesText}
          </p>
          {addedAt === undefined ? null : (
            <p className="mt-1 text-sm font-semibold opacity-75">
              {strings.detailSeenAt} {seenAtFormatter.format(addedAt)}
            </p>
          )}
        </section>

        {error === null ? null : (
          <p role="alert" className="mt-4 text-base font-bold text-[#b3261e] dark:text-[#f2a19b]">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}

function trapTab(event: KeyboardEvent, dialog: HTMLElement): void {
  const items = [...dialog.querySelectorAll<HTMLElement>(focusableSelector)];
  const first = items[0];
  const last = items.at(-1);
  if (first === undefined || last === undefined) {
    return;
  }
  const active = document.activeElement;
  const outside = !(active instanceof HTMLElement) || !items.includes(active);

  if (event.shiftKey) {
    if (outside || active === first) {
      event.preventDefault();
      last.focus();
    }
  } else if (outside || active === last) {
    event.preventDefault();
    first.focus();
  }
}

interface StateButtonProps {
  readonly active: boolean;
  readonly label: string;
  readonly onClick: () => void;
}

function StateButton({ active, label, onClick }: StateButtonProps) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`min-h-12 rounded-xl px-2 text-base font-bold ${
        active ? 'bg-[#b3261e] text-[#f7f1e3]' : 'bg-white dark:bg-[#101733]'
      }`}
    >
      {label}
    </button>
  );
}
