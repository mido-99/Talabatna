import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import type { RegisterSWOptions } from 'vite-plugin-pwa/types';
import { applyAppUpdate, createPwa, type PwaEnvironment, type ServiceWorkerRegistrar } from './pwa';

const installDismissedKey = 'talabatna-install-dismissed';

class BeforeInstallPromptEvent extends Event {
  readonly prompt = vi.fn(async () => undefined);

  constructor(readonly outcome: 'accepted' | 'dismissed' = 'dismissed') {
    super('beforeinstallprompt', { cancelable: true });
  }

  get userChoice(): Promise<{ outcome: 'accepted' | 'dismissed' }> {
    return Promise.resolve({ outcome: this.outcome });
  }
}

interface InstallStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function createStorage(initial: Record<string, string> = {}): InstallStorage {
  const values = new Map(Object.entries(initial));
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
    removeItem: (key) => {
      values.delete(key);
    },
  };
}

interface FakeRegistrar {
  readonly register: ServiceWorkerRegistrar;
  readonly updateServiceWorker: ReturnType<typeof vi.fn>;
  readonly options: () => RegisterSWOptions | undefined;
}

function createRegistrar(): FakeRegistrar {
  const updateServiceWorker = vi.fn<(_reloadPage?: boolean) => Promise<void>>(
    async () => undefined,
  );
  let received: RegisterSWOptions | undefined;
  const register: ServiceWorkerRegistrar = (options) => {
    received = options;
    return updateServiceWorker;
  };
  return { register, updateServiceWorker, options: () => received };
}

function createEnvironment(overrides: Partial<PwaEnvironment> = {}): PwaEnvironment {
  return {
    register: createRegistrar().register,
    installTarget: new EventTarget(),
    storage: createStorage(),
    ...overrides,
  };
}

describe('pwa update prompt', () => {
  it('update prompt shows when a worker is waiting', () => {
    const registrar = createRegistrar();
    const pwa = createPwa(createEnvironment({ register: registrar.register }));
    const listener = vi.fn();
    pwa.subscribe(listener);

    expect(pwa.getState().updateAvailable).toBe(false);

    registrar.options()?.onNeedRefresh?.();

    expect(pwa.getState().updateAvailable).toBe(true);
    expect(listener).toHaveBeenCalledOnce();
  });

  it('accepting the update tells the waiting worker to activate', () => {
    const registrar = createRegistrar();
    const pwa = createPwa(createEnvironment({ register: registrar.register }));
    registrar.options()?.onNeedRefresh?.();

    pwa.acceptUpdate();

    expect(registrar.updateServiceWorker).toHaveBeenCalledWith(true);
    expect(pwa.getState().updateAvailable).toBe(false);
  });
});

describe('pwa install prompt', () => {
  it('install prompt appears when the browser offers it', () => {
    const installTarget = new EventTarget();
    const pwa = createPwa(createEnvironment({ installTarget }));

    installTarget.dispatchEvent(new BeforeInstallPromptEvent());

    expect(pwa.getState().installAvailable).toBe(true);
  });

  it('dismissing the install prompt persists so it never shows again', () => {
    const installTarget = new EventTarget();
    const storage = createStorage();
    const pwa = createPwa(createEnvironment({ installTarget, storage }));

    installTarget.dispatchEvent(new BeforeInstallPromptEvent());
    pwa.dismissInstall();

    expect(storage.getItem(installDismissedKey)).toBe('1');
    expect(pwa.getState().installAvailable).toBe(false);

    installTarget.dispatchEvent(new BeforeInstallPromptEvent());
    expect(pwa.getState().installAvailable).toBe(false);
  });

  it('a stored dismissal keeps the prompt hidden on the next visit', () => {
    const installTarget = new EventTarget();
    const pwa = createPwa(
      createEnvironment({ installTarget, storage: createStorage({ [installDismissedKey]: '1' }) }),
    );

    installTarget.dispatchEvent(new BeforeInstallPromptEvent());

    expect(pwa.getState().installAvailable).toBe(false);
  });

  it('a completed install clears the dismissal', () => {
    const installTarget = new EventTarget();
    const storage = createStorage();
    const pwa = createPwa(createEnvironment({ installTarget, storage }));

    installTarget.dispatchEvent(new BeforeInstallPromptEvent());
    pwa.dismissInstall();
    installTarget.dispatchEvent(new Event('appinstalled'));

    expect(storage.getItem(installDismissedKey)).toBeNull();

    installTarget.dispatchEvent(new BeforeInstallPromptEvent());
    expect(pwa.getState().installAvailable).toBe(true);
  });

  it('uses the browser prompt to install and hides the banner', async () => {
    const installTarget = new EventTarget();
    const pwa = createPwa(createEnvironment({ installTarget }));
    const event = new BeforeInstallPromptEvent('accepted');
    installTarget.dispatchEvent(event);

    await pwa.promptInstall();

    expect(event.prompt).toHaveBeenCalledOnce();
    expect(pwa.getState().installAvailable).toBe(false);
  });

  it('hides the banner without throwing when the browser prompt is stale', async () => {
    const installTarget = new EventTarget();
    const pwa = createPwa(createEnvironment({ installTarget }));
    const event = new BeforeInstallPromptEvent();
    event.prompt.mockRejectedValueOnce(new Error('stale prompt'));
    installTarget.dispatchEvent(event);

    await expect(pwa.promptInstall()).resolves.toBeUndefined();

    expect(pwa.getState().installAvailable).toBe(false);
  });
});

describe('pwa data safety', () => {
  it('never touches the Dexie tables that hold the outbox', () => {
    const forbidden = /indexedDB|from ['"](?:dexie|\.\/db)['"]/i;

    expect(sourceOf('./pwa.ts')).not.toMatch(forbidden);
    expect(sourceOf('./sw.ts')).not.toMatch(forbidden);
  });
});

function sourceOf(relativePath: string): string {
  return readFileSync(new URL(relativePath, import.meta.url), 'utf8');
}

describe('applyAppUpdate', () => {
  it('accepts the waiting worker instead of reloading', () => {
    const registrar = createRegistrar();
    const pwa = createPwa(createEnvironment({ register: registrar.register }));
    registrar.options()?.onNeedRefresh?.();
    const reload = vi.fn();
    applyAppUpdate(pwa, reload);
    expect(registrar.updateServiceWorker).toHaveBeenCalledWith(true);
    expect(reload).not.toHaveBeenCalled();
  });

  it('reloads when no worker is waiting', () => {
    const registrar = createRegistrar();
    const pwa = createPwa(createEnvironment({ register: registrar.register }));
    const reload = vi.fn();
    applyAppUpdate(pwa, reload);
    expect(reload).toHaveBeenCalledOnce();
    expect(registrar.updateServiceWorker).not.toHaveBeenCalled();
  });
});
