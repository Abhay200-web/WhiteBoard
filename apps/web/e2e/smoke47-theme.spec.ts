import { expect, test } from '@playwright/test';

import { signInOwner } from './helpers';

// Settings > Appearance, through the real UI: the theme can be forced to light or dark against
// the system setting, is kept after a reload, and "Match system" follows the system again.
// Runs after smoke46-card-labels.spec.ts.
const LIGHT = 'rgb(247, 247, 245)';
const DARK = 'rgb(18, 18, 17)';

test('a chosen theme overrides the system and survives a reload', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await signInOwner(page);
  await page.goto('/settings/account');
  const body = page.locator('body');
  const theme = page.getByLabel('Theme');
  await expect(theme).toHaveValue('system');
  await expect(body).toHaveCSS('background-color', LIGHT);

  await theme.selectOption('dark');
  await expect(body).toHaveCSS('background-color', DARK);
  await page.reload();
  await expect(theme).toHaveValue('dark');
  await expect(body).toHaveCSS('background-color', DARK);

  await theme.selectOption('light');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(body).toHaveCSS('background-color', LIGHT);

  await theme.selectOption('system');
  await expect(body).toHaveCSS('background-color', DARK);
  await page.reload();
  await expect(theme).toHaveValue('system');
  await expect(body).toHaveCSS('background-color', DARK);
});
