import type { RegisterSWOptions } from 'vite-plugin-pwa/types';

/**
 * The update and install prompts are single-page concerns: they keep the
 * outbox untouched and only ever message the service worker or the browser.
 * Nothing here reads or writes the local database, so an update cannot lose
 * queued ops.
 */

export type ServiceWorkerRegistrar = (
  options?: RegisterSWOptions,
) => (reloadPage?: boolean) => Promise<void>;

export interface PwaState {
  readonly updateAvailable: boolean;
  readonly installAvailable: boolean;
}

export interface Pwa {
  subscribe(listener: () => void): () => void;
  getState(): PwaState;
  acceptUpdate(): void;
  promptInstall(): Promise<void>;
  dismissInstall(): void;
}

export interface PwaEnvironment {
  readonly register: ServiceWorkerRegistrar;
  /** Usually `window`; the event target the browser offers installs on. */
  readonly installTarget: EventTarget;
  readonly storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
}

const installDismissedKey = 'talabatna-install-dismissed';

interface DeferredInstallPrompt extends Event {
  prompt(): Promise<void>;
  readonly userChoice: Promise<{ readonly outcome: 'accepted' | 'dismissed' }>;
}

export function createPwa({ register, installTarget, storage }: PwaEnvironment): Pwa {
  let state: PwaState = { updateAvailable: false, installAvailable: false };
  let deferredPrompt: DeferredInstallPrompt | null = null;
  const listeners = new Set<() => void>();

  function setState(next: PwaState): void {
    if (
      next.updateAvailable === state.updateAvailable &&
      next.installAvailable === state.installAvailable
    ) {
      return;
    }
    state = next;
    for (const listener of listeners) {
      listener();
    }
  }

  function isInstallDismissed(): boolean {
    try {
      return storage.getItem(installDismissedKey) === '1';
    } catch {
      // Blocked storage only costs us the memory across visits.
      return false;
    }
  }

  function rememberDismissedInstall(): void {
    try {
      storage.setItem(installDismissedKey, '1');
    } catch {
      // Blocked storage still hides the prompt for this session.
    }
  }

  function forgetDismissedInstall(): void {
    try {
      storage.removeItem(installDismissedKey);
    } catch {
      // Nothing to recover: a stale dismissal only hides the prompt.
    }
  }

  function handleBeforeInstallPrompt(event: Event): void {
    event.preventDefault();
    deferredPrompt = event as DeferredInstallPrompt;
    if (!isInstallDismissed()) {
      setState({ ...state, installAvailable: true });
    }
  }

  function handleAppInstalled(): void {
    deferredPrompt = null;
    forgetDismissedInstall();
    setState({ ...state, installAvailable: false });
  }

  installTarget.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
  installTarget.addEventListener('appinstalled', handleAppInstalled);

  const updateServiceWorker = register({
    immediate: true,
    onNeedRefresh: () => {
      setState({ ...state, updateAvailable: true });
    },
  });

  function acceptUpdate(): void {
    setState({ ...state, updateAvailable: false });
    void updateServiceWorker(true);
  }

  async function promptInstall(): Promise<void> {
    const prompt = deferredPrompt;
    if (prompt === null) {
      return;
    }
    deferredPrompt = null;
    let outcome: 'accepted' | 'dismissed';
    try {
      await prompt.prompt();
      ({ outcome } = await prompt.userChoice);
    } catch {
      // A stale prompt cannot be shown again; the browser re-fires the event on a later visit.
      setState({ ...state, installAvailable: false });
      return;
    }
    if (outcome === 'accepted') {
      setState({ ...state, installAvailable: false });
      return;
    }
    dismissInstall();
  }

  function dismissInstall(): void {
    deferredPrompt = null;
    rememberDismissedInstall();
    setState({ ...state, installAvailable: false });
  }

  return {
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getState: () => state,
    acceptUpdate,
    promptInstall,
    dismissInstall,
  };
}

/**
 * The sync "update required" button: activate a waiting worker when there is
 * one (its `controlling` event reloads the page), otherwise reload directly.
 */
export function applyAppUpdate(pwa: Pwa, reload: () => void): void {
  if (pwa.getState().updateAvailable) {
    pwa.acceptUpdate();
    return;
  }
  reload();
}
