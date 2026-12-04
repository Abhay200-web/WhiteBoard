import { expect, test } from '@playwright/test';

import { signInOwner } from './helpers';

// Labels are typed onto a card from its right-click menu, offered to the next card, taken off
// again, and still there after a reload. Runs after smoke45-colour-lock.spec.ts.
test('label cards', async ({ page }) => {
  await signInOwner(page);
  await page.getByRole('link', { name: 'Projects', exact: true }).click();
  await page.getByRole('link', { name: 'New project' }).click();
  await page.getByLabel('Project name').fill('Card labels');
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByRole('heading', { name: 'Card labels' })).toBeVisible();
  await page.getByRole('link', { name: 'Open board' }).click();
  await expect(page.getByLabel('Connection')).toHaveText('Live', { timeout: 15_000 });

  const items = page.locator('[data-item]');
  const canvas = (await page.getByRole('region', { name: 'Board canvas' }).boundingBox())!;
  for (const [text, x] of [
    ['First idea', 200],
    ['Second idea', 700],
  ] as const) {
    await page.mouse.dblclick(canvas.x + x, canvas.y + 120);
    await page.getByLabel('Note text').fill(text);
    await page.getByText('Drag the background').click();
  }
  const dialog = page.getByRole('dialog', { name: 'Labels' });
  const open = async (text: string) => {
    await items.filter({ hasText: text }).click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Labels' }).click();
  };
  const tags = page.getByRole('region', { name: 'Board canvas' }).locator('[data-label="Urgent"]');

  await open('First idea');
  await dialog.getByLabel('New label').fill('Urgent');
  await dialog.getByRole('button', { name: 'Add' }).click();
  await expect(dialog.getByRole('checkbox', { name: 'Urgent' })).toBeChecked();
  await page.keyboard.press('Escape');
  await expect(tags).toHaveCount(1);

  // The second card is offered the same label.
  await open('Second idea');
  await dialog.getByRole('checkbox', { name: 'Urgent' }).check();
  await page.keyboard.press('Escape');
  await expect(tags).toHaveCount(2);

  await page.reload();
  await expect(page.getByLabel('Connection')).toHaveText('Live', { timeout: 15_000 });
  await expect(tags).toHaveCount(2);

  await open('First idea');
  await dialog.getByRole('checkbox', { name: 'Urgent' }).uncheck();
  await page.keyboard.press('Escape');
  await expect(tags).toHaveCount(1);
});
