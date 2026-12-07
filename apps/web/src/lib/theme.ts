import { readStored, writeStored } from './storage';

export type Theme = 'system' | 'light' | 'dark';

const KEY = 'wb.theme';

/** The choice kept on this PC or browser. Light when nothing was chosen, as in Milanote. */
export function readTheme(): Theme {
  const stored = readStored(KEY);
  return stored === 'system' || stored === 'dark' ? stored : 'light';
}

export function applyTheme(theme: Theme): void {
  if (theme === 'system') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
}

export function saveTheme(theme: Theme): void {
  writeStored(KEY, theme === 'light' ? null : theme);
  applyTheme(theme);
}
