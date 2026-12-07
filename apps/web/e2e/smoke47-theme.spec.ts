import { expect, test } from '@playwright/test';

import { signInOwner } from './helpers';

// Settings > Appearance, through the real UI: light is the default even on a dark system, a
// chosen theme is kept after a reload, and "Match system" follows the system.
// Runs after smoke46-card-labels.spec.ts.
const LIGHT = 'rgb(235, 237, 238)';
const DARK = 'rgb(28, 31, 36)';

test('light by default; a chosen theme survives a reload; "Match system" follows it', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await signInOwner(page);
  await page.goto('/settings/account');
  const body = page.locator('body');
  const theme = page.getByLabel('Theme');
  await expect(theme).toHaveValue('light');
  await expect(body).toHaveCSS('background-color', LIGHT);

  await theme.selectOption('dark');
  await expect(body).toHaveCSS('background-color', DARK);
  await page.reload();
  await expect(theme).toHaveValue('dark');
  await expect(body).toHaveCSS('background-color', DARK);

  await theme.selectOption('system');
  await expect(body).toHaveCSS('background-color', DARK);
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(body).toHaveCSS('background-color', LIGHT);
  await page.reload();
  await expect(theme).toHaveValue('system');

  await theme.selectOption('light');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(body).toHaveCSS('background-color', LIGHT);
});
