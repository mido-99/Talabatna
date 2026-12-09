import { useEffect } from 'react';

export const toastDurationMs = 2_000;

/** Default distance from the bottom edge; a caller can lift a toast clear of a bar. */
const defaultPositionClassName = 'bottom-24';

interface ToastProps {
  readonly message: string;
  readonly action?: { readonly label: string; readonly onClick: () => void };
  readonly onDismiss: () => void;
  readonly durationMs?: number;
  readonly positionClassName?: string;
}

export function Toast({
  message,
  action,
  onDismiss,
  durationMs = toastDurationMs,
  positionClassName = defaultPositionClassName,
}: ToastProps) {
  useEffect(() => {
    const timer = setTimeout(onDismiss, durationMs);
    return () => clearTimeout(timer);
  }, [onDismiss, durationMs]);

  return (
    <div
      role="status"
      className={`fixed inset-x-4 ${positionClassName} z-30 flex items-center gap-3 rounded-2xl bg-[#1f7a4d] p-3 text-[#f7f1e3] shadow-lg`}
    >
      <p className="flex-1 text-lg font-black">{message}</p>
      {action === undefined ? null : (
        <button
          type="button"
          onClick={action.onClick}
          className="min-h-12 rounded-xl bg-[#f7f1e3] px-4 text-base font-black text-[#1f7a4d]"
        >
          {action.label}
        </button>
      )}
    </div>
  );
}
