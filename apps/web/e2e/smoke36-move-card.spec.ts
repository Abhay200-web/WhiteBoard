import { expect, test } from '@playwright/test';

import { signInOwner } from './helpers';

// Moving cards between boards: drag a card onto a child board, find it in that board's Unsorted
// inbox, and send it back to the parent from its menu. Runs after smoke35-unsorted.spec.ts.
test('drag a card into a child board and move it back', async ({ page }) => {
  await signInOwner(page);
  await page.getByRole('link', { name: 'Projects', exact: true }).click();
  await page.getByRole('link', { name: 'New project' }).click();
  await page.getByLabel('Project name').fill('Moving cards');
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByRole('heading', { name: 'Moving cards' })).toBeVisible();
  await page.getByRole('link', { name: 'Open board' }).click();
  await expect(page.getByLabel('Connection')).toHaveText('Live', { timeout: 15_000 });

  await page.getByRole('button', { name: 'Board', exact: true }).click();
  await page.getByRole('dialog').getByLabel('Board name').fill('Ideas');
  await page.getByRole('dialog').getByRole('button', { name: 'Create board' }).click();
  const items = page.locator('[data-item]');
  const child = items.filter({ hasText: 'Ideas' });
  await expect(child).toBeVisible();

  // The board card sits where new cards appear, so move it out of the way first.
  const drag = async (what: typeof child, x: number, y: number) => {
    const box = (await what.boundingBox())!;
    await page.mouse.move(box.x + 30, box.y + 15);
    await page.mouse.down();
    await page.mouse.move(x, y, { steps: 8 });
    await page.mouse.up();
  };
  const canvas = (await page.getByRole('region', { name: 'Board canvas' }).boundingBox())!;
  await drag(child, canvas.x + 80, canvas.y + 60);

  await page.getByRole('button', { name: 'Note', exact: true }).click();
  await page.getByLabel('Note text').fill('Take me');
  await page.getByText('Drag the background').click();
  const note = items.filter({ hasText: 'Take me' });
  const target = (await child.boundingBox())!;
  await drag(note, target.x + target.width / 2, target.y + target.height / 2);
  await expect(note).toHaveCount(0);

  await child.dblclick();
  await expect(page.getByLabel('Connection')).toHaveText('Live', { timeout: 15_000 });
  await page.getByRole('button', { name: 'Unsorted (1)' }).click();
  const panel = page.getByRole('complementary', { name: 'Unsorted' });
  await expect(panel).toContainText('Take me');
  await panel.getByRole('button', { name: 'Place on board' }).click();

  await note.click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Move to Moving cards' }).click();
  await expect(note).toHaveCount(0);
  await page.getByRole('navigation', { name: 'Board trail' }).getByRole('link').click();
  await expect(page.getByRole('button', { name: 'Unsorted (1)' })).toBeVisible({ timeout: 15_000 });
});
