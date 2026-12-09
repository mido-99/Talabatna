import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPendingRemove, removeUndoWindowMs } from './pendingRemove';

interface FakeCartEntry {
  qtySteps: number;
  addedAt: number;
}

function createRig() {
  const cart = new Map<string, FakeCartEntry>([
    ['tomato', { qtySteps: 2, addedAt: 10 }],
    ['onion', { qtySteps: 1, addedAt: 20 }],
  ]);
  const commits: string[] = [];
  const visibilityListeners = new Set<() => void>();
  let errors = 0;
  let commitFails = false;

  const visibility = {
    visibilityState: 'visible',
    addEventListener: (type: string, listener: () => void): void => {
      if (type === 'visibilitychange') {
        visibilityListeners.add(listener);
      }
    },
    removeEventListener: (type: string, listener: () => void): void => {
      if (type === 'visibilitychange') {
        visibilityListeners.delete(listener);
      }
    },
    hide(): void {
      visibility.visibilityState = 'hidden';
      for (const listener of visibilityListeners) {
        listener();
      }
    },
  };

  const store = createPendingRemove({
    readEntry: async (slug) => cart.get(slug) ?? null,
    commitRemove: async (slug) => {
      if (commitFails) {
        throw new Error('commit failed');
      }
      commits.push(slug);
      cart.delete(slug);
    },
    setTimer: (handler, ms) => setTimeout(handler, ms),
    clearTimer: (handle) => clearTimeout(handle),
    visibilityTarget: visibility,
  });
  store.onRemoveError(() => {
    errors += 1;
  });

  return {
    store,
    cart,
    commits,
    visibility,
    errorCount: () => errors,
    failCommits: (on: boolean): void => {
      commitFails = on;
    },
    editEntry: (slug: string, edit: (entry: FakeCartEntry) => FakeCartEntry): void => {
      const entry = cart.get(slug);
      if (entry !== undefined) {
        cart.set(slug, edit(entry));
      }
    },
  };
}

/** Lets a fire-and-forget flush finish its read and its commit. */
async function settle(): Promise<void> {
  for (let step = 0; step < 4; step += 1) {
    await Promise.resolve();
  }
}

describe('pending remove', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('commits after 3000ms', async () => {
    const rig = createRig();
    await rig.store.requestRemove('tomato', 'طماطم');

    expect(rig.store.getPending()).toMatchObject({
      slug: 'tomato',
      name: 'طماطم',
      qtySteps: 2,
      addedAt: 10,
    });
    expect(rig.commits).toEqual([]);

    await vi.advanceTimersByTimeAsync(removeUndoWindowMs - 1);
    expect(rig.commits).toEqual([]);

    await vi.advanceTimersByTimeAsync(1);
    expect(rig.commits).toEqual(['tomato']);
    expect(rig.store.getPending()).toBeNull();
    expect(rig.cart.has('tomato')).toBe(false);
  });

  it('undo sends nothing', async () => {
    const rig = createRig();
    await rig.store.requestRemove('tomato', 'طماطم');

    rig.store.undoRemove();

    expect(rig.store.getPending()).toBeNull();
    await vi.advanceTimersByTimeAsync(removeUndoWindowMs);
    expect(rig.commits).toEqual([]);
    expect(rig.cart.has('tomato')).toBe(true);
  });

  it('second request flushes the first', async () => {
    const rig = createRig();
    await rig.store.requestRemove('tomato', 'طماطم');

    await rig.store.requestRemove('onion', 'بصل');
    await settle();

    expect(rig.commits).toEqual(['tomato']);
    expect(rig.store.getPending()).toMatchObject({ slug: 'onion' });
    await vi.advanceTimersByTimeAsync(removeUndoWindowMs);
    expect(rig.commits).toEqual(['tomato', 'onion']);
  });

  it('flush twice commits once', async () => {
    const rig = createRig();
    await rig.store.requestRemove('tomato', 'طماطم');

    await Promise.all([rig.store.flushRemove(), rig.store.flushRemove()]);

    expect(rig.commits).toEqual(['tomato']);
    expect(rig.store.getPending()).toBeNull();
  });

  it('skips when the entry is absent', async () => {
    const rig = createRig();
    await rig.store.requestRemove('tomato', 'طماطم');
    rig.cart.delete('tomato');

    await rig.store.flushRemove();

    expect(rig.commits).toEqual([]);
    expect(rig.store.getPending()).toBeNull();
    expect(rig.errorCount()).toBe(0);
  });

  it.each([
    (entry: FakeCartEntry): FakeCartEntry => ({ ...entry, qtySteps: 5 }),
    (entry: FakeCartEntry): FakeCartEntry => ({ ...entry, addedAt: 99 }),
  ])('skips when quantity or addedAt changed', async (edit) => {
    const rig = createRig();
    await rig.store.requestRemove('tomato', 'طماطم');
    rig.editEntry('tomato', edit);

    await rig.store.flushRemove();

    expect(rig.commits).toEqual([]);
    expect(rig.cart.has('tomato')).toBe(true);
  });

  it('failure clears pending and notifies listeners', async () => {
    const rig = createRig();
    await rig.store.requestRemove('tomato', 'طماطم');
    rig.failCommits(true);

    await rig.store.flushRemove();

    expect(rig.errorCount()).toBe(1);
    expect(rig.store.getPending()).toBeNull();
    expect(rig.cart.has('tomato')).toBe(true);
  });

  it('hidden visibility flushes', async () => {
    const rig = createRig();
    await rig.store.requestRemove('tomato', 'طماطم');

    rig.visibility.hide();

    expect(rig.store.getPending()).toBeNull();
    await settle();
    expect(rig.commits).toEqual(['tomato']);
  });
});
