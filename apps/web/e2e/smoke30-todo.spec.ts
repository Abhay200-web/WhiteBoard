import { expect, test } from '@playwright/test';

import { signInOwner } from './helpers';

// A to-do card on a board: Enter adds items, Escape saves, a tick is saved at once and can be
// undone, and everything is still there after a reload. Runs after smoke29.
test('a to-do card: add items, tick one, undo, reload keeps it', async ({ page }) => {
  await signInOwner(page);
  await page.getByRole('link', { name: 'Projects', exact: true }).click();
  await page.getByRole('link', { name: 'New project' }).click();
  await page.getByLabel('Project name').fill('To-do card');
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByRole('heading', { name: 'To-do card' })).toBeVisible();
  await page.getByRole('link', { name: 'Open board' }).click();
  await expect(page.getByLabel('Connection')).toHaveText('Live', { timeout: 15_000 });

  await page.getByRole('button', { name: 'To-do', exact: true }).click();
  await expect(page.getByLabel('Item 1')).toBeFocused();
  for (const text of ['Moodboard', 'Sketches', 'Colours', 'Type', 'Export']) {
    await page.keyboard.type(text);
    await page.keyboard.press('Enter');
  }
  await page.getByLabel('List title').fill('Logo work');
  await page.getByLabel('List title').press('Escape');

  // The empty last item is dropped, and the card has grown to show the last one.
  const card = page.locator('[data-item]').filter({ hasText: 'Logo work' });
  await expect(card.getByRole('checkbox')).toHaveCount(5);
  await expect(card.getByText('Export')).toBeInViewport({ ratio: 1 });

  const first = card.getByRole('checkbox', { name: 'Moodboard' });
  await first.click();
  await expect(first).toBeChecked();
  await page.keyboard.press('Control+z');
  await expect(first).not.toBeChecked();
  await page.keyboard.press('Control+y');
  await expect(first).toBeChecked();

  await page.reload();
  await expect(page.getByLabel('Connection')).toHaveText('Live', { timeout: 15_000 });
  await expect(first).toBeChecked();
  await expect(card.getByRole('checkbox')).toHaveCount(5);

  // Reopen by double-click on the title: the items are there to edit.
  await card.getByText('Logo work').dblclick();
  await expect(page.getByLabel('Item 5')).toHaveValue('Export');
});
