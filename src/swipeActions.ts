import type { CartState } from '../shared/ops';
import type { SwipeMapping } from './db';

/** What one physical swipe side does to a Cart entry. */
export type SwipeAction = 'bought' | 'later' | 'remove' | 'none';

/** One action per physical side; right is dx > 0, as `swipeDirection` reports. */
export interface SwipeActions {
  readonly right: SwipeAction;
  readonly left: SwipeAction;
}

export type SwipeSide = 'right' | 'left';

/** What a completed swipe asks the Cart page to do. */
export type SwipeOutcome =
  { readonly kind: 'state'; readonly state: CartState } | { readonly kind: 'remove' };

export const defaultSwipeActions: SwipeActions = { right: 'bought', left: 'later' };

const swipeActions = ['bought', 'later', 'remove', 'none'] as const;

function isSwipeAction(value: string): value is SwipeAction {
  return (swipeActions as readonly string[]).includes(value);
}

/**
 * The side's action picks the row; repeating Bought or Later undoes it.
 * Remove always removes, and a side set to nothing does nothing.
 */
export function swipeOutcome(
  state: CartState,
  side: SwipeSide,
  actions: SwipeActions,
): SwipeOutcome | null {
  const action = actions[side];
  if (action === 'none') {
    return null;
  }
  if (action === 'remove') {
    return { kind: 'remove' };
  }
  return { kind: 'state', state: action === state ? 'needed' : action };
}

/**
 * The combined `right|left` value wins; a missing or unreadable value falls
 * back to the typed legacy mapping; with neither, the default is Bought on
 * the right and Later on the left.
 */
export function parseSwipeActions(
  stored: string | undefined,
  legacy: SwipeMapping | undefined,
): SwipeActions {
  const parsed = parseStoredActions(stored);
  if (parsed !== null) {
    return parsed;
  }
  if (legacy === 'flipped') {
    return { right: 'later', left: 'bought' };
  }
  return defaultSwipeActions;
}

export function encodeSwipeActions(actions: SwipeActions): string {
  return `${actions.right}|${actions.left}`;
}

function parseStoredActions(stored: string | undefined): SwipeActions | null {
  if (stored === undefined) {
    return null;
  }
  const [right, left, extra] = stored.split('|');
  if (extra !== undefined || !isSwipeAction(right) || !isSwipeAction(left)) {
    return null;
  }
  return { right, left };
}
