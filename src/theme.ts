import { getSetting, writeSetting, type Theme } from './db';

const systemThemeQuery = '(prefers-color-scheme: dark)';

const themeStorageKey = 'talabatna-theme';

export function applyTheme(theme: Theme): void {
  mirrorThemeForFirstPaint(theme);
  const prefersDark = window.matchMedia(systemThemeQuery).matches;
  const dark = theme === 'dark' || (theme === 'system' && prefersDark);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
}

/**
 * The stored theme lives in Dexie, which is async, so index.html reads this
 * synchronous mirror before first paint. Calling it from applyTheme also
 * refreshes the mirror on startup for installs that predate the key.
 */
function mirrorThemeForFirstPaint(theme: Theme): void {
  try {
    localStorage.setItem(themeStorageKey, theme);
  } catch {
    // Storage can be blocked (private mode); the next first paint then follows
    // the system preference, which only costs a brief flash.
  }
}

export async function saveTheme(theme: Theme): Promise<void> {
  applyTheme(theme);
  await writeSetting('theme', theme);
}

export function watchSystemTheme(): () => void {
  const query = window.matchMedia(systemThemeQuery);

  async function followSystem(): Promise<void> {
    const stored = await getSetting('theme');
    if (stored === undefined || stored === 'system') {
      applyTheme('system');
    }
  }

  function handleSystemThemeChange(): void {
    void followSystem();
  }

  query.addEventListener('change', handleSystemThemeChange);
  return () => {
    query.removeEventListener('change', handleSystemThemeChange);
  };
}
