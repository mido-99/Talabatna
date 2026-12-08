import type { ItemId } from '../shared/ops';

let highlightedItem: ItemId | null = null;
const listeners = new Set<() => void>();

export function getHighlightItem(): ItemId | null {
  return highlightedItem;
}

export function setHighlightItem(item: ItemId): void {
  highlightedItem = item;
  notify();
}

export function clearHighlightItem(): void {
  if (highlightedItem === null) {
    return;
  }
  highlightedItem = null;
  notify();
}

export function subscribeHighlight(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notify(): void {
  for (const listener of listeners) {
    listener();
  }
}
