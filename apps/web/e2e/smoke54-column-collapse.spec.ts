import { expect, test } from '@playwright/test';

import { signInOwner } from './helpers';

// A column collapses from its right-click menu and expands again. The menu label follows the
// column's state, and the state is kept after a reload. Runs after smoke53-drive.spec.ts.
test.describe.configure({ mode: 'serial' });

test('a column collapses and expands from its menu, and keeps the state after a reload', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await signInOwner(page);
  await page.getByRole('link', { name: 'Projects', exact: true }).click();
  await page.getByRole('link', { name: 'New project' }).click();
  await page.getByLabel('Project name').fill('Column collapse');
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByRole('heading', { name: 'Column collapse' })).toBeVisible();
  await page.getByRole('link', { name: 'Open board' }).click();
  await expect(page.getByLabel('Connection')).toHaveText('Live', { timeout: 15_000 });

  await page.getByRole('button', { name: 'Column', exact: true }).click();
  await page.getByLabel('Column title').fill('Ideas');
  await page.getByText('Drag the background').click();
  await expect(page.getByText('Ideas', { exact: true })).toBeVisible();

  await page.getByText('Ideas', { exact: true }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Collapse column' }).click();
  await page.getByText('Ideas', { exact: true }).click({ button: 'right' });
  await expect(page.getByRole('menuitem', { name: 'Expand column' })).toBeVisible();
  await page.keyboard.press('Escape');

  await page.reload();
  await expect(page.getByLabel('Connection')).toHaveText('Live', { timeout: 15_000 });
  await page.getByText('Ideas', { exact: true }).click({ button: 'right' });
  await expect(page.getByRole('menuitem', { name: 'Expand column' })).toBeVisible();
  await page.getByRole('menuitem', { name: 'Expand column' }).click();
  await page.getByText('Ideas', { exact: true }).click({ button: 'right' });
  await expect(page.getByRole('menuitem', { name: 'Collapse column' })).toBeVisible();
  await page.keyboard.press('Escape');
});
