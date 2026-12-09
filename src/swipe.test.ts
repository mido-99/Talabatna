import { describe, expect, it } from 'vitest';
import { isHorizontalDrag, swipeDirection } from './swipe';

describe('swipe', () => {
  it('a horizontal drag resolves to a physical direction', () => {
    expect(swipeDirection(60, 6)).toBe('right');
    expect(swipeDirection(-60, 6)).toBe('left');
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
