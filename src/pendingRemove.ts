import { readCart } from './db';
import { submitOp } from './sync';

/** How long a Member can bring a removed Cart entry back, in milliseconds. */
export const removeUndoWindowMs = 3_000;

/** The two fields that prove an entry is still the one the Member removed. */
interface PendingRemoveEntry {
  readonly qtySteps: number;
  readonly addedAt: number;
}

/** A Cart entry hidden on this phone until the undo window ends. */
export interface PendingRemove extends PendingRemoveEntry {
  readonly id: number;
  readonly slug: string;
  readonly name: string;
}

/**
 * The slice of `document` the store listens to, so a test can inject a fake.
 * Only `hidden` ends the undo window; becoming visible does not.
 */
export interface VisibilityTarget {
  readonly visibilityState: string;
  addEventListener(type: 'visibilitychange', listener: () => void): void;
  removeEventListener(type: 'visibilitychange', listener: () => void): void;
}

export interface PendingRemoveDeps {
  readonly readEntry: (slug: string) => Promise<PendingRemoveEntry | null>;
  readonly commitRemove: (slug: string) => Promise<void>;
  readonly setTimer: (handler: () => void, ms: number) => ReturnType<typeof setTimeout>;
  readonly clearTimer: (handle: ReturnType<typeof setTimeout>) => void;
  readonly visibilityTarget?: VisibilityTarget | null;
}

export interface PendingRemoveStore {
  requestRemove(slug: string, name: string): Promise<void>;
  undoRemove(): void;
  flushRemove(): Promise<void>;
  subscribePending(listener: () => void): () => void;
  getPending(): PendingRemove | null;
  onRemoveError(listener: () => void): () => void;
}

/**
 * Module store for the 3-second remove window, in the style of
 * `src/highlight.ts`. It lives outside the Cart page, so switching tabs does
 * not end the window, and it never commits on unmount.
 */
export function createPendingRemove(deps: PendingRemoveDeps): PendingRemoveStore {
  let pending: PendingRemove | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let lastId = 0;
  const pendingListeners = new Set<() => void>();
  const errorListeners = new Set<() => void>();

  function notify(listeners: ReadonlySet<() => void>): void {
    for (const listener of listeners) {
      listener();
    }
  }

  function clearPending(): void {
    if (timer !== null) {
      deps.clearTimer(timer);
      timer = null;
    }
    if (pending === null) {
      return;
    }
    pending = null;
    notify(pendingListeners);
  }

  async function flushRemove(): Promise<void> {
    const removed = pending;
    if (removed === null) {
      return;
    }
    clearPending();
    try {
      const entry = await deps.readEntry(removed.slug);
      if (entry === null) {
        return;
      }
      if (entry.qtySteps !== removed.qtySteps || entry.addedAt !== removed.addedAt) {
        return;
      }
      await deps.commitRemove(removed.slug);
    } catch {
      notify(errorListeners);
    }
  }

  async function requestRemove(slug: string, name: string): Promise<void> {
    let entry: PendingRemoveEntry | null;
    try {
      entry = await deps.readEntry(slug);
    } catch {
      notify(errorListeners);
      return;
    }
    if (entry === null) {
      return;
    }
    // The flush and the new pending entry happen in one synchronous step after
    // the only await, so two quick taps can neither leave the first tap's timer
    // armed nor overwrite an entry that another request just made pending.
    if (pending !== null) {
      void flushRemove();
    }
    lastId += 1;
    pending = { id: lastId, slug, name, qtySteps: entry.qtySteps, addedAt: entry.addedAt };
    timer = deps.setTimer(() => {
      void flushRemove();
    }, removeUndoWindowMs);
    notify(pendingListeners);
  }

  function undoRemove(): void {
    clearPending();
  }

  function subscribePending(listener: () => void): () => void {
    pendingListeners.add(listener);
    return () => {
      pendingListeners.delete(listener);
    };
  }

  function onRemoveError(listener: () => void): () => void {
    errorListeners.add(listener);
    return () => {
      errorListeners.delete(listener);
    };
  }

  function handleVisibilityChange(): void {
    if (deps.visibilityTarget?.visibilityState !== 'hidden') {
      return;
    }
    void flushRemove();
  }

  deps.visibilityTarget?.addEventListener('visibilitychange', handleVisibilityChange);

  return {
    requestRemove,
    undoRemove,
    flushRemove,
    subscribePending,
    getPending: () => pending,
    onRemoveError,
  };
}

/** The Cart as this phone shows it: without the entry sitting in its undo window. */
export function cartWithoutPending<T>(
  cart: ReadonlyMap<string, T>,
  pending: PendingRemove | null,
): ReadonlyMap<string, T> {
  if (pending === null || !cart.has(pending.slug)) {
    return cart;
  }
  const visible = new Map(cart);
  visible.delete(pending.slug);
  return visible;
}

const defaultPendingRemove = createPendingRemove({
  readEntry: async (slug) => (await readCart()).get(slug) ?? null,
  commitRemove: (slug) => submitOp({ type: 'remove', item: slug }),
  setTimer: (handler, ms) => setTimeout(handler, ms),
  clearTimer: (handle) => clearTimeout(handle),
  visibilityTarget: typeof document === 'undefined' ? null : document,
});

export const requestRemove = defaultPendingRemove.requestRemove;
export const undoRemove = defaultPendingRemove.undoRemove;
export const flushRemove = defaultPendingRemove.flushRemove;
export const subscribePending = defaultPendingRemove.subscribePending;
export const getPending = defaultPendingRemove.getPending;
export const onRemoveError = defaultPendingRemove.onRemoveError;
