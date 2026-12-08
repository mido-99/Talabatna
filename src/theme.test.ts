import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyTheme } from './theme';

const themeStorageKey = 'talabatna-theme';

interface FirstPaintResult {
  readonly theme: string | undefined;
  readonly colorScheme: string | undefined;
}

function firstPaint(script: string, stored: string | null, prefersDark: boolean): FirstPaintResult {
  const dataset: Record<string, string> = {};
  const style: Record<string, string> = {};
  const document = { documentElement: { dataset, style } };
  const window = { matchMedia: () => ({ matches: prefersDark }) };
  const localStorage = {
    getItem: (key: string) => (key === themeStorageKey ? stored : null),
  };

  new Function('window', 'document', 'localStorage', script)(window, document, localStorage);

  return { theme: dataset.theme, colorScheme: style.colorScheme };
}

function firstPaintScript(): string {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const match = new RegExp(String.raw`<script>([\s\S]*?${themeStorageKey}[\s\S]*?)</script>`).exec(
    html,
  );
  if (match === null) {
    throw new Error(`index.html has no first-paint theme script reading ${themeStorageKey}`);
  }
  return match[1];
}

describe('first paint theme script', () => {
  it.each([
    ['dark', false, 'dark'],
    ['light', true, 'light'],
    ['system', true, 'dark'],
    ['system', false, 'light'],
    [null, true, 'dark'],
    [null, false, 'light'],
    ['purple', true, 'dark'],
  ])(
    'stored %s with prefers-dark=%s paints %s',
    (stored: string | null, prefersDark: boolean, expected: string) => {
      const painted = firstPaint(firstPaintScript(), stored, prefersDark);

      expect(painted.theme).toBe(expected);
      expect(painted.colorScheme).toBe(expected);
    },
  );

  it('falls back to the light theme when storage is unavailable', () => {
    const script = firstPaintScript();
    const dataset: Record<string, string> = {};
    const style: Record<string, string> = {};
    const document = { documentElement: { dataset, style } };
    const window = {
      matchMedia: () => {
        throw new Error('matchMedia is blocked');
      },
    };
    const localStorage = {
      getItem: () => {
        throw new Error('storage is blocked');
      },
    };

    new Function('window', 'document', 'localStorage', script)(window, document, localStorage);

    expect(document.documentElement.dataset.theme).toBe('light');
  });
});

describe('applyTheme', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('mirrors the chosen theme for the first paint script', () => {
    const setItem = vi.fn();
    vi.stubGlobal('localStorage', { setItem, getItem: () => null, removeItem: vi.fn() });
    vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) });
    vi.stubGlobal('document', { documentElement: { dataset: {}, style: {} } });

    applyTheme('dark');

    expect(setItem).toHaveBeenCalledWith(themeStorageKey, 'dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
  });
});
