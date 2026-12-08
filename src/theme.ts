import { getSetting, writeSetting, type Theme } from './db';

const systemThemeQuery = '(prefers-color-scheme: dark)';

export function applyTheme(theme: Theme): void {
  const prefersDark = window.matchMedia(systemThemeQuery).matches;
  const dark = theme === 'dark' || (theme === 'system' && prefersDark);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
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
