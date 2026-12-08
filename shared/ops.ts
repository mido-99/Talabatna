import type { UnitId } from './units.js';

export const opsVersion = 2;

export type OpsVersion = typeof opsVersion;

export type MemberId = string;

export type ItemId = string;

export type CategoryId = string;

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

export interface CatalogAddOp extends BaseOp {
  readonly type: 'catalog_add';
  readonly name: string;
  readonly emoji: string;
  readonly category: CategoryId;
  readonly unit: UnitId;
  /** When set, the new item is also added to the Cart with this many whole units. */
  readonly qtySteps?: number;
}

export interface CatalogEditOp extends BaseOp {
  readonly type: 'catalog_edit';
  readonly item: ItemId;
  readonly name: string;
  readonly emoji: string;
  readonly category: CategoryId;
  readonly unit: UnitId;
}

export interface CatalogHideOp extends BaseOp {
  readonly type: 'catalog_hide';
  readonly item: ItemId;
}

export interface CatalogRestoreOp extends BaseOp {
  readonly type: 'catalog_restore';
  readonly item: ItemId;
}

export interface CategoryAddOp extends BaseOp {
  readonly type: 'category_add';
  readonly name: string;
  readonly color: string;
}

export interface CategoryEditOp extends BaseOp {
  readonly type: 'category_edit';
  readonly category: CategoryId;
  readonly name: string;
  readonly color: string;
}

export type CatalogOp =
  CatalogAddOp | CatalogEditOp | CatalogHideOp | CatalogRestoreOp | CategoryAddOp | CategoryEditOp;

export type SyncOp = CartOp | CatalogOp;
