import { useEffect } from 'react';

export const toastDurationMs = 2_000;

interface ToastProps {
  readonly message: string;
  readonly action?: { readonly label: string; readonly onClick: () => void };
  readonly onDismiss: () => void;
}

export function Toast({ message, action, onDismiss }: ToastProps) {
  useEffect(() => {
    const timer = setTimeout(onDismiss, toastDurationMs);
    return () => clearTimeout(timer);
  }, [onDismiss]);

  return (
    <div
      role="status"
      className="fixed inset-x-4 bottom-24 z-30 flex items-center gap-3 rounded-2xl bg-[#1f7a4d] p-3 text-[#f7f1e3] shadow-lg"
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
