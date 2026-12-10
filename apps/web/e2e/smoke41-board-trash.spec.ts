import { expect, test } from '@playwright/test';

import { signInOwner, openProjects } from './helpers';

// A child board moved to the trash is listed in the trash panel and goes back to its place when
// restored. Runs after smoke40-card-trash.spec.ts.
test('move a board to the trash and restore it', async ({ page }) => {
  await signInOwner(page);
  await openProjects(page);
  await page.getByRole('link', { name: 'New project' }).click();
  await page.getByLabel('Project name').fill('Board trash');
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByRole('heading', { name: 'Board trash' })).toBeVisible();
  await page.getByRole('link', { name: 'Open board' }).click();
  await expect(page.getByLabel('Connection')).toHaveText('Live', { timeout: 15_000 });

  await page.getByRole('button', { name: 'Board', exact: true }).click();
  await page.getByRole('dialog').getByLabel('Board name').fill('Old ideas');
  await page.getByRole('dialog').getByRole('button', { name: 'Create board' }).click();
  const child = page.locator('[data-item]').filter({ hasText: 'Old ideas' });
  await expect(child).toBeVisible();
  const before = (await child.boundingBox())!;

  await child.click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Move board to trash' }).click();
  await expect(child).toHaveCount(0);
  // The trash opens beside the toolbar; a click elsewhere on the board closes it.
  await page.getByRole('button', { name: 'Trash (0)' }).click();
  const panel = page.getByRole('complementary', { name: 'Trash' });

  await panel.getByRole('button', { name: 'Restore board Old ideas' }).click();
  await expect(child).toBeVisible();
  await expect(panel.getByRole('region', { name: 'Boards in the trash' })).toHaveCount(0);
  const after = (await child.boundingBox())!;
  expect(Math.abs(after.x - before.x)).toBeLessThan(2);
  expect(Math.abs(after.y - before.y)).toBeLessThan(2);
  await child.dblclick();
  await expect(page.getByRole('navigation', { name: 'Board trail' })).toContainText('Old ideas');
});
