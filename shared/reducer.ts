import type {
  AddOp,
  CartOp,
  CartState,
  ItemId,
  MemberId,
  OpStatus,
  RemoveOp,
  SetNoteOp,
  SetStateOp,
  SetUnitOp,
} from './ops.js';
import type { UnitId } from './units.js';
import { clampSteps } from './units.js';

export interface CartEntry {
  readonly item: ItemId;
  readonly qtySteps: number;
  readonly unit: UnitId;
  readonly note: string;
  readonly state: CartState;
  readonly contributors: readonly MemberId[];
}

export type Cart = ReadonlyMap<ItemId, CartEntry>;

export interface ApplyOpResult {
  readonly cart: Cart;
  readonly status: OpStatus;
}

export function applyOp(cart: Cart, op: CartOp): ApplyOpResult {
  switch (op.type) {
    case 'add':
      return applyAdd(cart, op);
    case 'set_state':
      return applySetState(cart, op);
    case 'set_note':
      return applySetNote(cart, op);
    case 'set_unit':
      return applySetUnit(cart, op);
    case 'remove':
      return applyRemove(cart, op);
    case 'finish_trip':
      return applyFinishTrip(cart);
  }
}

function applyAdd(cart: Cart, op: AddOp): ApplyOpResult {
  const entry = cart.get(op.item);

  if (entry !== undefined && entry.unit !== op.unit) {
    return { cart, status: 'dropped' };
  }

  const qtySteps = clampSteps(op.unit, (entry?.qtySteps ?? 0) + op.deltaSteps);

  if (qtySteps === 0) {
    return { cart: removeEntry(cart, op.item), status: 'applied' };
  }

  const next = new Map(cart);
  next.set(op.item, {
    item: op.item,
    qtySteps,
    unit: op.unit,
    note: entry?.note ?? '',
    state: 'needed',
    contributors: withContributor(entry?.contributors ?? [], op.actor),
  });
  return { cart: next, status: 'applied' };
}

function applySetState(cart: Cart, op: SetStateOp): ApplyOpResult {
  const entry = cart.get(op.item);

  if (entry === undefined) {
    return { cart, status: 'dropped' };
  }

  const next = new Map(cart);
  next.set(op.item, { ...entry, state: op.state });
  return { cart: next, status: 'applied' };
}

function applySetNote(cart: Cart, op: SetNoteOp): ApplyOpResult {
  const entry = cart.get(op.item);

  if (entry === undefined) {
    return { cart, status: 'dropped' };
  }

  const next = new Map(cart);
  next.set(op.item, { ...entry, note: op.note });
  return { cart: next, status: 'applied' };
}

function applySetUnit(cart: Cart, op: SetUnitOp): ApplyOpResult {
  const entry = cart.get(op.item);
  const qtySteps = clampSteps(op.unit, op.qtySteps);

  if (qtySteps === 0) {
    return { cart: removeEntry(cart, op.item), status: 'applied' };
  }

  const next = new Map(cart);
  next.set(
    op.item,
    entry === undefined
      ? {
          item: op.item,
          qtySteps,
          unit: op.unit,
          note: '',
          state: 'needed',
          contributors: [op.actor],
        }
      : { ...entry, unit: op.unit, qtySteps },
  );
  return { cart: next, status: 'applied' };
}

function applyRemove(cart: Cart, op: RemoveOp): ApplyOpResult {
  if (!cart.has(op.item)) {
    return { cart, status: 'dropped' };
  }

  return { cart: removeEntry(cart, op.item), status: 'applied' };
}

function applyFinishTrip(cart: Cart): ApplyOpResult {
  const next = new Map<ItemId, CartEntry>();

  for (const [item, entry] of cart) {
    if (entry.state !== 'bought') {
      next.set(item, entry);
    }
  }

  return { cart: next, status: 'applied' };
}

function removeEntry(cart: Cart, item: ItemId): Cart {
  if (!cart.has(item)) {
    return cart;
  }

  const next = new Map(cart);
  next.delete(item);
  return next;
}

function withContributor(contributors: readonly MemberId[], actor: MemberId): readonly MemberId[] {
  return contributors.includes(actor) ? contributors : [...contributors, actor];
}
