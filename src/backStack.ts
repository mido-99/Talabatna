/**
 * Makes the Android back button walk the screens the person opened, newest
 * first, instead of leaving the app. Every open screen pushes one history
 * entry; a back press pops it and closes that screen. At the Cart with nothing
 * open, the first back press only asks to press again, and the second leaves.
 */

interface Layer {
  readonly close: () => void;
}

const exitWindowMs = 2_000;

const layers: Layer[] = [];
let ignoredPops = 0;
let listening = false;

let rootAsk: (() => void) | null = null;
let rootArmed = false;
let rootTimer: ReturnType<typeof setTimeout> | undefined;

function handlePop(): void {
  if (ignoredPops > 0) {
    ignoredPops -= 1;
    return;
  }

  const top = layers.pop();
  if (top !== undefined) {
    top.close();
    return;
  }

  if (rootAsk === null) {
    return;
  }
  if (rootArmed) {
    // The second press: step off the guard entry and let the app close.
    rootArmed = false;
    clearTimeout(rootTimer);
    window.history.back();
    return;
  }
  window.history.pushState(null, '');
  rootArmed = true;
  clearTimeout(rootTimer);
  rootTimer = setTimeout(() => {
    rootArmed = false;
  }, exitWindowMs);
  rootAsk();
}

function listen(): void {
  if (!listening) {
    listening = true;
    window.addEventListener('popstate', handlePop);
  }
}

/** Registers an open screen; returns the call that removes it when the screen closes itself. */
export function openLayer(close: () => void): () => void {
  listen();
  const layer: Layer = { close };
  layers.push(layer);
  window.history.pushState(null, '');

  return () => {
    const index = layers.indexOf(layer);
    if (index === -1) {
      return;
    }
    layers.splice(index, 1);
    ignoredPops += 1;
    window.history.back();
  };
}

/** Turns on the press-again-to-exit guard; `ask` shows the hint. Returns the call that turns it off. */
export function guardRoot(ask: () => void): () => void {
  listen();
  rootAsk = ask;
  window.history.pushState(null, '');
  return () => {
    rootAsk = null;
    rootArmed = false;
    clearTimeout(rootTimer);
    ignoredPops += 1;
    window.history.back();
  };
}
