import { useSyncExternalStore } from 'react';
import { strings } from '../shared/strings';
import type { Pwa } from './pwa';

// Sits above the sync UpdatePrompt (bottom-24) so both stay visible when a
// deploy ships a new worker and a new API version together.
export function PwaPrompts({ pwa }: { readonly pwa: Pwa }) {
  const state = useSyncExternalStore(pwa.subscribe, pwa.getState);

  if (!state.updateAvailable && !state.installAvailable) {
    return null;
  }

  return (
    <div className="fixed inset-x-4 bottom-56 z-30 flex flex-col gap-2">
      {state.updateAvailable ? <UpdateSheet onUpdate={pwa.acceptUpdate} /> : null}
      {state.installAvailable ? (
        <InstallBanner onInstall={() => void pwa.promptInstall()} onDismiss={pwa.dismissInstall} />
      ) : null}
    </div>
  );
}

function UpdateSheet({ onUpdate }: { readonly onUpdate: () => void }) {
  return (
    <div
      role="alert"
      className="rounded-2xl bg-[#e8a317] p-4 text-[#1c2a5e] shadow-lg dark:bg-[#f0b234]"
    >
      <p className="text-base font-bold">{strings.pwaUpdateTitle}</p>
      <p className="mt-1 text-sm font-medium">{strings.pwaUpdateBody}</p>
      <button
        type="button"
        onClick={onUpdate}
        className="mt-3 min-h-12 w-full rounded-xl bg-[#1c2a5e] px-4 font-bold text-[#f7f1e3]"
      >
        {strings.pwaUpdateAction}
      </button>
    </div>
  );
}

interface InstallBannerProps {
  readonly onInstall: () => void;
  readonly onDismiss: () => void;
}

function InstallBanner({ onInstall, onDismiss }: InstallBannerProps) {
  return (
    <div
      role="status"
      className="rounded-2xl bg-[#f7f1e3] p-4 text-[#1c2a5e] shadow-lg dark:bg-[#16204a] dark:text-[#f7f1e3]"
    >
      <p className="text-base font-bold">{strings.pwaInstallTitle}</p>
      <p className="mt-1 text-sm font-medium">{strings.pwaInstallBody}</p>
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={onInstall}
          className="min-h-12 flex-1 rounded-xl bg-[#b3261e] px-4 font-bold text-[#f7f1e3]"
        >
          {strings.pwaInstallAction}
        </button>
        <button
          type="button"
          onClick={onDismiss}
          className="min-h-12 flex-1 rounded-xl bg-white px-4 font-bold text-[#1c2a5e] dark:bg-[#101733] dark:text-[#f7f1e3]"
        >
          {strings.pwaInstallLater}
        </button>
      </div>
    </div>
  );
}
