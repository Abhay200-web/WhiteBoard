import { expect, test } from '@playwright/test';

import { signInOwner } from './helpers';

// A column takes a colour from its right-click menu: the whole column is tinted, and the colour
// strip shows on its top edge too. Runs after smoke51-sketch.spec.ts.
test.describe.configure({ mode: 'serial' });

test('a column takes a colour from its menu', async ({ page }) => {
  test.setTimeout(120_000);
  await signInOwner(page);
  await page.getByRole('link', { name: 'Projects', exact: true }).click();
  await page.getByRole('link', { name: 'New project' }).click();
  await page.getByLabel('Project name').fill('Column colour');
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByRole('heading', { name: 'Column colour' })).toBeVisible();
  await page.getByRole('link', { name: 'Open board' }).click();
  await expect(page.getByLabel('Connection')).toHaveText('Live', { timeout: 15_000 });

  await page.getByRole('button', { name: 'Column', exact: true }).click();
  await page.getByLabel('Column title').fill('Ideas');
  await page.getByText('Drag the background').click();
  await expect(page.getByText('Ideas', { exact: true })).toBeVisible();

  await expect(page.locator('[data-column-tint]')).toHaveCount(0);
  await page.getByText('Ideas', { exact: true }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Colour Teal' }).click();
  await expect(page.locator('[data-column-tint="#1f9fa6"]')).toHaveCount(1);
});
