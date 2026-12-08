import { describe, expect, it } from 'vitest';
import { isHorizontalDrag, swipeDirection, swipeStateFor } from './swipe';

describe('swipe', () => {
  it('right swipe is bought by default in RTL', () => {
    expect(swipeDirection(60, 6)).toBe('right');
    expect(swipeStateFor('needed', 'right', 'default')).toBe('bought');
    expect(swipeStateFor('needed', 'left', 'default')).toBe('later');
  });

  it('flipped mapping flips only interpretation', () => {
    expect(swipeDirection(-60, 6)).toBe('left');
    expect(swipeStateFor('needed', 'right', 'flipped')).toBe('later');
    expect(swipeStateFor('needed', 'left', 'flipped')).toBe('bought');
  });

  it('swiping a bought card again undoes it', () => {
    expect(swipeStateFor('bought', 'right', 'default')).toBe('needed');
    expect(swipeStateFor('bought', 'left', 'default')).toBe('later');
  });

  it('a mostly vertical or short drag is not a swipe', () => {
    expect(swipeDirection(60, 90)).toBeNull();
    expect(swipeDirection(20, 2)).toBeNull();
  });

  it('starts a horizontal drag only past a sideways movement', () => {
    expect(isHorizontalDrag(7, 1)).toBe(false);
    expect(isHorizontalDrag(40, 60)).toBe(false);
    expect(isHorizontalDrag(8, 1)).toBe(true);
    expect(isHorizontalDrag(-20, 4)).toBe(true);
  });
});
