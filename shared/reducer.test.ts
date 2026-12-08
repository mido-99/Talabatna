import { describe, expect, it } from 'vitest';
import type { AddOp, FinishTripOp, RemoveOp, SetNoteOp, SetStateOp, SetUnitOp } from './ops';
import type { Cart, CartEntry } from './reducer';
import { applyOp } from './reducer';

function entry(overrides: Partial<CartEntry> = {}): CartEntry {
  return {
    item: 'tomato',
    qtySteps: 1,
    unit: 'kilo',
    note: '',
    state: 'needed',
    contributors: ['m1'],
    ...overrides,
  };
}

function cart(...entries: CartEntry[]): Cart {
  return new Map(entries.map((item) => [item.item, item]));
}

function add(overrides: Partial<AddOp> = {}): AddOp {
  return {
    v: 1,
    op_id: 'add-1',
    actor: 'm1',
    type: 'add',
    item: 'tomato',
    unit: 'kilo',
    deltaSteps: 1,
    ...overrides,
  };
}

function setState(overrides: Partial<SetStateOp> = {}): SetStateOp {
  return {
    v: 1,
    op_id: 'state-1',
    actor: 'm1',
    type: 'set_state',
    item: 'tomato',
    state: 'bought',
    ...overrides,
  };
}

function setNote(overrides: Partial<SetNoteOp> = {}): SetNoteOp {
  return {
    v: 1,
    op_id: 'note-1',
    actor: 'm1',
    type: 'set_note',
    item: 'tomato',
    note: 'ناعم',
    ...overrides,
  };
}

function setUnit(overrides: Partial<SetUnitOp> = {}): SetUnitOp {
  return {
    v: 1,
    op_id: 'unit-1',
    actor: 'm1',
    type: 'set_unit',
    item: 'tomato',
    unit: 'box',
    qtySteps: 1,
    ...overrides,
  };
}

function remove(overrides: Partial<RemoveOp> = {}): RemoveOp {
  return { v: 1, op_id: 'remove-1', actor: 'm1', type: 'remove', item: 'tomato', ...overrides };
}

function finishTrip(overrides: Partial<FinishTripOp> = {}): FinishTripOp {
  return { v: 1, op_id: 'trip-1', actor: 'm1', type: 'finish_trip', ...overrides };
}

describe('reducer', () => {
  it('add recreates a removed entry', () => {
    const emptied = applyOp(cart(entry()), remove()).cart;

    const result = applyOp(emptied, add({ deltaSteps: 3, actor: 'm2' }));

    expect(result.status).toBe('applied');
    expect(result.cart.get('tomato')).toEqual({
      item: 'tomato',
      qtySteps: 3,
      unit: 'kilo',
      note: '',
      state: 'needed',
      contributors: ['m2'],
    });
  });

  it('add on bought sets needed', () => {
    const result = applyOp(
      cart(entry({ qtySteps: 2, state: 'bought' })),
      add({ deltaSteps: 1, actor: 'm2' }),
    );

    expect(result.status).toBe('applied');
    expect(result.cart.get('tomato')).toMatchObject({
      qtySteps: 3,
      state: 'needed',
      contributors: ['m1', 'm2'],
    });
  });

  it('stale unit add is dropped', () => {
    const before = cart(entry({ qtySteps: 2, unit: 'kilo' }));

    const result = applyOp(before, add({ unit: 'box', deltaSteps: 1 }));

    expect(result.status).toBe('dropped');
    expect(result.cart).toBe(before);
  });

  it('add on later sets needed', () => {
    const result = applyOp(cart(entry({ qtySteps: 2, state: 'later' })), add({ deltaSteps: 2 }));

    expect(result.cart.get('tomato')).toMatchObject({ qtySteps: 4, state: 'needed' });
  });

  it('add unions contributors without duplicates', () => {
    const first = applyOp(cart(entry({ contributors: ['m1'] })), add({ actor: 'm1' }));
    expect(first.cart.get('tomato')?.contributors).toEqual(['m1']);

    const second = applyOp(first.cart, add({ op_id: 'add-2', actor: 'm2' }));
    expect(second.cart.get('tomato')?.contributors).toEqual(['m1', 'm2']);
  });

  it('zero removes the entry', () => {
    const toZero = applyOp(cart(entry({ qtySteps: 1 })), add({ deltaSteps: -1 }));
    expect(toZero.status).toBe('applied');
    expect(toZero.cart.has('tomato')).toBe(false);

    const belowZero = applyOp(cart(entry({ qtySteps: 1 })), add({ deltaSteps: -4 }));
    expect(belowZero.cart.has('tomato')).toBe(false);
  });

  it('add clamps to 99 units', () => {
    const result = applyOp(cart(entry({ qtySteps: 395 })), add({ deltaSteps: 10 }));

    expect(result.cart.get('tomato')?.qtySteps).toBe(396);
  });

  it('set_unit resets to one step', () => {
    const result = applyOp(
      cart(entry({ qtySteps: 6, note: 'حلو' })),
      setUnit({ unit: 'box', qtySteps: 1 }),
    );

    expect(result.status).toBe('applied');
    expect(result.cart.get('tomato')).toEqual({
      item: 'tomato',
      qtySteps: 1,
      unit: 'box',
      note: 'حلو',
      state: 'needed',
      contributors: ['m1'],
    });
  });

  it('set_unit recreates a missing entry', () => {
    const result = applyOp(new Map(), setUnit({ unit: 'liter', qtySteps: 1, actor: 'm2' }));

    expect(result.status).toBe('applied');
    expect(result.cart.get('tomato')).toEqual({
      item: 'tomato',
      qtySteps: 1,
      unit: 'liter',
      note: '',
      state: 'needed',
      contributors: ['m2'],
    });
  });

  it('entry-scoped ops on missing entries are dropped', () => {
    for (const op of [setState(), setNote(), remove()]) {
      const result = applyOp(new Map(), op);

      expect(result.status).toBe('dropped');
      expect(result.cart.size).toBe(0);
    }
  });

  it('set_state overwrites the entry state', () => {
    const result = applyOp(cart(entry({ state: 'needed' })), setState({ state: 'later' }));

    expect(result.status).toBe('applied');
    expect(result.cart.get('tomato')?.state).toBe('later');
  });

  it('set_note overwrites the entry note', () => {
    const result = applyOp(cart(entry({ note: 'قديم' })), setNote({ note: 'جديد' }));

    expect(result.status).toBe('applied');
    expect(result.cart.get('tomato')?.note).toBe('جديد');
  });

  it('remove deletes the entry', () => {
    const result = applyOp(cart(entry()), remove());

    expect(result.status).toBe('applied');
    expect(result.cart.has('tomato')).toBe(false);
  });

  it('finish_trip removes bought entries only', () => {
    const result = applyOp(
      cart(
        entry({ item: 'tomato', state: 'needed' }),
        entry({ item: 'milk', state: 'bought' }),
        entry({ item: 'eggs', state: 'later' }),
      ),
      finishTrip(),
    );

    expect(result.status).toBe('applied');
    expect([...result.cart.keys()]).toEqual(['tomato', 'eggs']);
  });

  it('applyOp does not mutate the input cart', () => {
    const original = entry({ qtySteps: 2 });
    const before = cart(original);

    applyOp(before, add({ deltaSteps: 1 }));

    expect(before.get('tomato')).toBe(original);
    expect(original.qtySteps).toBe(2);
  });
});
