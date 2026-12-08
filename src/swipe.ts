import { type MouseEvent, type PointerEvent, useRef, useState } from 'react';
import type { CartState } from '../shared/ops';
import type { SwipeMapping } from './db';

const swipeThreshold = 48;
const dragStart = 8;

export type SwipeDirection = 'right' | 'left';

/**
 * True once the finger has moved far enough sideways to be a swipe rather
 * than a tap or a vertical scroll. Capture is taken only from this point, so a
 * tap keeps its natural click target.
 */
export function isHorizontalDrag(dx: number, dy: number): boolean {
  return Math.abs(dx) >= dragStart && Math.abs(dx) > Math.abs(dy);
}

/**
 * Physical direction of a mostly horizontal drag. The threshold keeps a tap
 * from becoming a state change, and the vertical check leaves scrolling alone.
 */
export function swipeDirection(dx: number, dy: number): SwipeDirection | null {
  if (Math.abs(dx) < swipeThreshold || Math.abs(dx) <= Math.abs(dy)) {
    return null;
  }
  return dx > 0 ? 'right' : 'left';
}

/**
 * The mapping flips which state a physical direction means, never the
 * direction itself: the card always follows the finger. Repeating the state a
 * card already has undoes it (Bought back to needed).
 */
export function swipeStateFor(
  state: CartState,
  direction: SwipeDirection,
  mapping: SwipeMapping,
): CartState {
  const boughtDirection: SwipeDirection = mapping === 'default' ? 'right' : 'left';
  const target: CartState = direction === boughtDirection ? 'bought' : 'later';
  return target === state ? 'needed' : target;
}

export interface SwipeOptions {
  readonly state: CartState;
  readonly mapping: SwipeMapping;
  readonly onSwipe: (state: CartState) => void;
}

export interface SwipeHandlers {
  readonly onPointerDown: (event: PointerEvent<HTMLElement>) => void;
  readonly onPointerMove: (event: PointerEvent<HTMLElement>) => void;
  readonly onPointerUp: (event: PointerEvent<HTMLElement>) => void;
  readonly onPointerCancel: () => void;
  readonly onClickCapture: (event: MouseEvent<HTMLElement>) => void;
}

export interface SwipeControls {
  readonly handlers: SwipeHandlers;
  readonly offset: number;
  readonly dragging: boolean;
}

/**
 * Pointer-event swipe for one patch. `offset` is the raw horizontal
 * displacement, so the patch follows the finger in both mappings; the card
 * applies it as `translateX` and never flips it for RTL.
 */
export function useSwipe(options: SwipeOptions): SwipeControls {
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const startRef = useRef<{ x: number; y: number; pointerId: number } | null>(null);
  const movedRef = useRef(false);
  const [offset, setOffset] = useState(0);
  const [dragging, setDragging] = useState(false);

  function handlePointerDown(event: PointerEvent<HTMLElement>): void {
    if (event.pointerType === 'mouse' && event.button !== 0) {
      return;
    }
    startRef.current = { x: event.clientX, y: event.clientY, pointerId: event.pointerId };
    movedRef.current = false;
    setDragging(true);
  }

  function handlePointerMove(event: PointerEvent<HTMLElement>): void {
    const start = startRef.current;
    if (start === null || event.pointerId !== start.pointerId) {
      return;
    }
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (!isHorizontalDrag(dx, dy)) {
      return;
    }
    movedRef.current = true;
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    setOffset(dx);
  }

  function handlePointerUp(event: PointerEvent<HTMLElement>): void {
    const start = startRef.current;
    if (start === null || event.pointerId !== start.pointerId) {
      return;
    }
    startRef.current = null;
    const direction = swipeDirection(event.clientX - start.x, event.clientY - start.y);
    if (direction === null) {
      // A short or cancelled drag is a tap: let the browser's click through.
      movedRef.current = false;
    } else {
      const { state, mapping, onSwipe } = optionsRef.current;
      movedRef.current = true;
      onSwipe(swipeStateFor(state, direction, mapping));
    }
    setOffset(0);
    setDragging(false);
  }

  function handlePointerCancel(): void {
    startRef.current = null;
    movedRef.current = false;
    setOffset(0);
    setDragging(false);
  }

  function handleClickCapture(event: MouseEvent<HTMLElement>): void {
    if (!movedRef.current) {
      return;
    }
    movedRef.current = false;
    event.preventDefault();
    event.stopPropagation();
  }

  return {
    offset,
    dragging,
    handlers: {
      onPointerDown: handlePointerDown,
      onPointerMove: handlePointerMove,
      onPointerUp: handlePointerUp,
      onPointerCancel: handlePointerCancel,
      onClickCapture: handleClickCapture,
    },
  };
}
