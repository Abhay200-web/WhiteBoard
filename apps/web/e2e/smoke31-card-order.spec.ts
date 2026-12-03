import { expect, test } from '@playwright/test';

import { signInOwner } from './helpers';

// The right-click menu changes which of two overlapping cards is on top, and the order is kept.
// Runs after smoke30-todo.spec.ts.
test('send to back and bring to front change which card is on top', async ({ page }) => {
  await signInOwner(page);
  await page.getByRole('link', { name: 'Projects', exact: true }).click();
  await page.getByRole('link', { name: 'New project' }).click();
  await page.getByLabel('Project name').fill('Card order');
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByRole('heading', { name: 'Card order' })).toBeVisible();
  await page.getByRole('link', { name: 'Open board' }).click();
  await expect(page.getByLabel('Connection')).toHaveText('Live', { timeout: 15_000 });

  // Two notes added in the same spot: the second covers the first.
  for (const text of ['Below', 'Above']) {
    await page.getByRole('button', { name: 'Note', exact: true }).click();
    await page.getByLabel('Note text').fill(text);
    await page.getByText('Drag the background').click();
  }
  const cards = page.locator('[data-item]');
  await expect(cards).toHaveText(['Below', 'Above']);

  await cards.last().click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Send to back' }).click();
  await expect(cards).toHaveText(['Above', 'Below']);

  await page.reload();
  await expect(page.getByLabel('Connection')).toHaveText('Live', { timeout: 15_000 });
  await expect(cards).toHaveText(['Above', 'Below']);

  // "Below" now covers "Above"; send it back again, then bring it to the front.
  await cards.last().click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Send to back' }).click();
  await expect(cards).toHaveText(['Below', 'Above']);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(cards).toHaveText(['Above', 'Below']);
  await cards.last().click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Bring to front' }).click();
  await expect(cards).toHaveText(['Above', 'Below']);
});
