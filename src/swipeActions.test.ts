import { describe, expect, it } from 'vitest';
import { cartStates, type CartState } from '../shared/ops';
import {
  parseSwipeActions,
  swipeOutcome,
  type SwipeAction,
  type SwipeOutcome,
  type SwipeSide,
} from './swipeActions';

const sides: readonly SwipeSide[] = ['right', 'left'];

function sideOnly(side: SwipeSide, action: SwipeAction) {
  return side === 'right'
    ? { right: action, left: 'none' as const }
    : { right: 'none' as const, left: action };
}

describe('swipe actions', () => {
  it('outcome table', () => {
    const expected: Record<SwipeAction, Record<CartState, SwipeOutcome | null>> = {
      bought: {
        needed: { kind: 'state', state: 'bought' },
        bought: { kind: 'state', state: 'needed' },
        later: { kind: 'state', state: 'bought' },
      },
      later: {
        needed: { kind: 'state', state: 'later' },
        bought: { kind: 'state', state: 'later' },
        later: { kind: 'state', state: 'needed' },
      },
      remove: {
        needed: { kind: 'remove' },
        bought: { kind: 'remove' },
        later: { kind: 'remove' },
      },
      none: { needed: null, bought: null, later: null },
    };

    for (const action of Object.keys(expected) as SwipeAction[]) {
      for (const state of cartStates) {
        for (const side of sides) {
          expect(swipeOutcome(state, side, sideOnly(side, action))).toEqual(
            expected[action][state],
          );
        }
      }
    }
  });

  it('parse stored value', () => {
    expect(parseSwipeActions('remove|none', undefined)).toEqual({ right: 'remove', left: 'none' });
    expect(parseSwipeActions('bought|later', 'flipped')).toEqual({
      right: 'bought',
      left: 'later',
    });
  });

  it('invalid stored value falls back to legacy', () => {
    expect(parseSwipeActions('bought|sideways', 'flipped')).toEqual({
      right: 'later',
      left: 'bought',
    });
    expect(parseSwipeActions('bought|later|none', 'default')).toEqual({
      right: 'bought',
      left: 'later',
    });
  });

  it('legacy default and flipped convert', () => {
    expect(parseSwipeActions(undefined, undefined)).toEqual({ right: 'bought', left: 'later' });
    expect(parseSwipeActions(undefined, 'default')).toEqual({ right: 'bought', left: 'later' });
    expect(parseSwipeActions(undefined, 'flipped')).toEqual({ right: 'later', left: 'bought' });
  });

  it('stored value wins over legacy', () => {
    expect(parseSwipeActions('none|remove', 'flipped')).toEqual({ right: 'none', left: 'remove' });
  });
});
