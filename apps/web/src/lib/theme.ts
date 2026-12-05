import { readStored, writeStored } from './storage';

export type Theme = 'system' | 'light' | 'dark';

const KEY = 'wb.theme';

/** The choice kept on this PC or browser; anything else means "follow the system". */
export function readTheme(): Theme {
  const stored = readStored(KEY);
  return stored === 'light' || stored === 'dark' ? stored : 'system';
}

export function applyTheme(theme: Theme): void {
  if (theme === 'system') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
}

export function saveTheme(theme: Theme): void {
  writeStored(KEY, theme === 'system' ? null : theme);
  applyTheme(theme);
}
