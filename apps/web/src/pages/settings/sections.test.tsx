import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';

import { readTheme } from '../../lib/theme';
import { AppearanceCard } from './sections';

afterEach(() => {
  delete document.documentElement.dataset.theme;
  localStorage.clear();
});

it('starts light, applies and keeps the chosen theme; "Match system" clears it', () => {
  render(<AppearanceCard />);
  const select = screen.getByLabelText('Theme');
  expect(select).toHaveValue('light');

  fireEvent.change(select, { target: { value: 'dark' } });
  expect(document.documentElement.dataset.theme).toBe('dark');
  expect(readTheme()).toBe('dark');

  fireEvent.change(select, { target: { value: 'system' } });
  expect(document.documentElement.dataset.theme).toBeUndefined();
  expect(readTheme()).toBe('system');

  fireEvent.change(select, { target: { value: 'light' } });
  expect(document.documentElement.dataset.theme).toBe('light');
  expect(readTheme()).toBe('light');
});
