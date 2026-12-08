import type { UnitId } from './units';

export const opsVersion = 1;

export type OpsVersion = typeof opsVersion;

export type MemberId = string;

export type ItemId = string;

export const cartStates = ['needed', 'bought', 'later'] as const;

export type CartState = (typeof cartStates)[number];

export const opStatuses = ['applied', 'duplicate', 'dropped'] as const;

export type OpStatus = (typeof opStatuses)[number];

interface BaseOp {
  readonly v: OpsVersion;
  readonly op_id: string;
  readonly actor: MemberId;
}

export interface AddOp extends BaseOp {
  readonly type: 'add';
  readonly item: ItemId;
  readonly unit: UnitId;
  readonly deltaSteps: number;
}

export interface SetStateOp extends BaseOp {
  readonly type: 'set_state';
  readonly item: ItemId;
  readonly state: CartState;
}

export interface SetNoteOp extends BaseOp {
  readonly type: 'set_note';
  readonly item: ItemId;
  readonly note: string;
}

export interface SetUnitOp extends BaseOp {
  readonly type: 'set_unit';
  readonly item: ItemId;
  readonly unit: UnitId;
  readonly qtySteps: number;
}

export interface RemoveOp extends BaseOp {
  readonly type: 'remove';
  readonly item: ItemId;
}

export interface FinishTripOp extends BaseOp {
  readonly type: 'finish_trip';
}

export type CartOp = AddOp | SetStateOp | SetNoteOp | SetUnitOp | RemoveOp | FinishTripOp;
