import { useEffect, useRef } from 'react';
import { strings } from '../../shared/strings';

interface FinishBarProps {
  readonly confirming: boolean;
  readonly boughtCount: number;
  readonly neededCount: number;
  readonly onShare: () => void;
  readonly onStartConfirm: () => void;
  readonly onCancel: () => void;
  readonly onConfirm: () => void;
}

/** The saffron Trip-finish bar, with a two-tap confirm that needs no gesture. */
export function FinishBar({
  confirming,
  boughtCount,
  neededCount,
  onShare,
  onStartConfirm,
  onCancel,
  onConfirm,
}: FinishBarProps) {
  const finishRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const returnFocusRef = useRef(false);

  useEffect(() => {
    if (confirming) {
      confirmRef.current?.focus();
    } else if (returnFocusRef.current) {
      returnFocusRef.current = false;
      finishRef.current?.focus();
    }
  }, [confirming]);

  function cancel(): void {
    returnFocusRef.current = true;
    onCancel();
  }

  return (
    <div className="sticky bottom-0 z-10 border-t-2 border-[#1c2a5e]/15 bg-[#f7f1e3] px-4 pb-3 pt-3 dark:border-[#f7f1e3]/15 dark:bg-[#101733]">
      {confirming ? (
        <div role="group" aria-label={strings.cartFinishConfirmTitle}>
          <p className="text-lg font-black">{strings.cartFinishConfirmTitle}</p>
          <p className="mt-1 text-sm font-semibold opacity-80">{strings.cartFinishConfirmBody}</p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={cancel}
              className="min-h-12 rounded-xl bg-white px-4 text-base font-bold dark:bg-[#16204a]"
            >
              {strings.cartFinishCancel}
            </button>
            <button
              ref={confirmRef}
              type="button"
              onClick={onConfirm}
              className="min-h-12 rounded-xl bg-[#e8a317] px-4 text-base font-black text-[#1c2a5e]"
            >
              {strings.cartFinishConfirm}
            </button>
          </div>
        </div>
      ) : (
        <div className="flex items-stretch gap-2">
          <button
            type="button"
            onClick={onShare}
            disabled={neededCount === 0}
            title={neededCount === 0 ? strings.cartNothingToShare : undefined}
            className="min-h-14 shrink-0 rounded-2xl border-2 border-[#1c2a5e] px-4 text-base font-bold disabled:opacity-40 dark:border-[#f7f1e3]"
          >
            {strings.cartShare}
          </button>
          <button
            ref={finishRef}
            type="button"
            onClick={onStartConfirm}
            disabled={boughtCount === 0}
            className="min-h-14 flex-1 rounded-2xl bg-[#e8a317] px-4 text-lg font-black text-[#1c2a5e] shadow-[0_2px_8px_rgba(28,42,94,0.3)] active:translate-y-px disabled:opacity-40 disabled:shadow-none"
          >
            {strings.cartFinish}
          </button>
        </div>
      )}
    </div>
  );
}
