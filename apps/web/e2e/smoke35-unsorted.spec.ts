import { expect, test } from '@playwright/test';

import { signInOwner } from './helpers';

// The Unsorted inbox of a board: park a card from its menu or by dragging it onto the panel, and
// bring it back by dragging it out or with Place on board. Runs after smoke34-reactions.spec.ts.
test('park cards in Unsorted and bring them back', async ({ page }) => {
  await signInOwner(page);
  await page.getByRole('link', { name: 'Projects', exact: true }).click();
  await page.getByRole('link', { name: 'New project' }).click();
  await page.getByLabel('Project name').fill('Inbox');
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByRole('heading', { name: 'Inbox' })).toBeVisible();
  await page.getByRole('link', { name: 'Open board' }).click();
  await expect(page.getByLabel('Connection')).toHaveText('Live', { timeout: 15_000 });

  await page.getByRole('button', { name: 'Note', exact: true }).click();
  await page.getByLabel('Note text').fill('For later');
  await page.getByText('Drag the background').click();
  const onBoard = page.locator('[data-item]');
  const panel = page.getByRole('complementary', { name: 'Unsorted' });

  await onBoard.click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Move to Unsorted' }).click();
  await expect(onBoard).toHaveCount(0);
  await page.getByRole('button', { name: 'Unsorted (1)' }).click();
  await expect(panel).toContainText('For later');

  // Drag it out onto the canvas; it stays there after a reload.
  const canvas = page.getByRole('region', { name: 'Board canvas' });
  await panel.locator('[draggable]').dragTo(canvas, { targetPosition: { x: 120, y: 90 } });
  await expect(onBoard).toHaveText('For later');
  await expect(page.getByRole('button', { name: 'Unsorted (0)' })).toBeVisible();
  await page.reload();
  await expect(onBoard).toHaveText('For later', { timeout: 15_000 });

  // Drag it from the board onto the panel, then undo, then park it again and use Place.
  await page.getByRole('button', { name: 'Unsorted (0)' }).click();
  const dragOntoPanel = async () => {
    const from = (await onBoard.boundingBox())!;
    const to = (await panel.boundingBox())!;
    await page.mouse.move(from.x + 40, from.y + 20);
    await page.mouse.down();
    await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 8 });
    await page.mouse.up();
  };
  await dragOntoPanel();
  await expect(onBoard).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(onBoard).toHaveCount(1);
  await dragOntoPanel();
  await panel.getByRole('button', { name: 'Place on board' }).click();
  await expect(onBoard).toHaveText('For later');
});
