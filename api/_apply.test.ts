import { describe, expect, it } from 'vitest';
import type { AddOp } from '../shared/ops';
import { hasUnsupportedOpVersion, parseCartOp } from './_apply';

const actor = 'member-1';

function addOp(overrides: Partial<AddOp> = {}): AddOp {
  return {
    v: 2,
    op_id: 'add-1',
    actor,
    type: 'add',
    item: 'tomato',
    unit: 'kilo',
    deltaSteps: 2,
    ...overrides,
  };
}

describe('parseCartOp', () => {
  it('keeps a well-formed op with the authenticated actor', () => {
    const op = addOp();

    expect(parseCartOp(op, actor)).toEqual({
      v: 2,
      op_id: 'add-1',
      actor,
      type: 'add',
      item: 'tomato',
      unit: 'kilo',
      deltaSteps: 2,
    });
  });

  it.each<[string, unknown]>([
    ['an unsupported version', { ...addOp(), v: 1 }],
    ['a foreign actor', addOp({ actor: 'member-2' })],
    ['an unknown op type', { ...addOp(), type: 'rename' }],
    ['a missing item', addOp({ item: '' })],
    ['an unknown unit', { ...addOp(), unit: 'sack' }],
    ['a fractional delta', addOp({ deltaSteps: 1.5 })],
    ['a state the cart does not have', { ...addOp(), type: 'set_state', state: 'done' }],
    ['a non-text note', { ...addOp(), type: 'set_note', note: 7 }],
    ['an op_id over 100 characters', addOp({ op_id: 'x'.repeat(101) })],
    ['an item over 100 characters', addOp({ item: 'x'.repeat(101) })],
    ['a note over 200 characters', { ...addOp(), type: 'set_note', note: 'x'.repeat(201) }],
    ['a note with a NUL character', { ...addOp(), type: 'set_note', note: 'bad\u0000note' }],
    ['a non-object op', 'add'],
    ['a null op', null],
  ])('drops %s', (_label, value) => {
    expect(parseCartOp(value, actor)).toBeNull();
  });

  it('keeps inputs exactly at the bounds', () => {
    const value = {
      ...addOp({ op_id: 'z'.repeat(100), item: 'x'.repeat(100) }),
      type: 'set_note',
      note: 'y'.repeat(200),
    };

    expect(parseCartOp(value, actor)).not.toBeNull();
  });
});

describe('parseCartOp catalog ops', () => {
  const base = { v: 2, op_id: 'catalog-1', actor } as const;

  it('keeps a well-formed catalog add', () => {
    const op = {
      ...base,
      type: 'catalog_add',
      name: 'شيبسي',
      emoji: '🍟',
      category: 'grocery',
      unit: 'bag',
    };

    expect(parseCartOp(op, actor)).toEqual(op);
  });

  it('keeps a well-formed category edit', () => {
    const op = {
      ...base,
      type: 'category_edit',
      category: 'other',
      name: 'حلويات',
      color: '#aabbcc',
    };

    expect(parseCartOp(op, actor)).toEqual(op);
  });

  it.each<[string, unknown]>([
    [
      'an unknown unit',
      {
        ...base,
        type: 'catalog_add',
        name: 'شيبسي',
        emoji: '🍟',
        category: 'grocery',
        unit: 'sack',
      },
    ],
    [
      'a missing category',
      {
        ...base,
        type: 'catalog_add',
        name: 'شيبسي',
        emoji: '🍟',
        category: '',
        unit: 'bag',
      },
    ],
    [
      'a non-emoji value',
      {
        ...base,
        type: 'catalog_add',
        name: 'شيبسي',
        emoji: 'chips',
        category: 'grocery',
        unit: 'bag',
      },
    ],
    [
      'a name over 80 characters',
      { ...base, type: 'category_add', name: 'ن'.repeat(81), color: '#aabbcc' },
    ],
    ['a malformed colour', { ...base, type: 'category_add', name: 'حلويات', color: 'red' }],
    ['a missing item to hide', { ...base, type: 'catalog_hide', item: '' }],
  ])('drops a catalog op with %s', (_label, value) => {
    expect(parseCartOp(value, actor)).toBeNull();
  });
});

describe('hasUnsupportedOpVersion', () => {
  it('flags an op object built for another version', () => {
    expect(hasUnsupportedOpVersion([addOp()])).toBe(false);
    expect(hasUnsupportedOpVersion([{ ...addOp(), v: 1 }])).toBe(true);
  });

  it('ignores non-object values and objects without a version', () => {
    expect(hasUnsupportedOpVersion(['add', null, { op_id: 'x' }])).toBe(false);
  });
});
