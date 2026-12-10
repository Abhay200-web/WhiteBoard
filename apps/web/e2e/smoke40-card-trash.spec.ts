import { expect, test } from '@playwright/test';

import { signInOwner, openProjects } from './helpers';

// A board's trash: a deleted card waits there, comes back by button or by dragging it onto the
// board, and is gone once the trash is emptied. Runs after smoke39-line-attach.spec.ts.
test('delete a card, restore it from the trash, and empty the trash', async ({ page }) => {
  await signInOwner(page);
  await openProjects(page);
  await page.getByRole('link', { name: 'New project' }).click();
  await page.getByLabel('Project name').fill('Card trash');
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByRole('heading', { name: 'Card trash' })).toBeVisible();
  await page.getByRole('link', { name: 'Open board' }).click();
  await expect(page.getByLabel('Connection')).toHaveText('Live', { timeout: 15_000 });

  await page.getByRole('button', { name: 'Note', exact: true }).click();
  await page.getByLabel('Note text').fill('Keep me');
  await page.getByLabel('Connection').click();
  const note = page.locator('[data-item]').filter({ hasText: 'Keep me' });
  const remove = async () => {
    await note.click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Move to trash' }).click();
    await expect(note).toHaveCount(0);
  };

  await remove();
  // Still there after a reload: the trash belongs to the board.
  await page.reload();
  await expect(page.getByLabel('Connection')).toHaveText('Live', { timeout: 15_000 });
  await page.getByRole('button', { name: 'Trash (1)' }).click();
  const panel = page.getByRole('complementary', { name: 'Trash' });
  await expect(panel.getByRole('region', { name: 'Today' })).toContainText('Keep me');
  await panel.getByRole('button', { name: 'Restore' }).click();
  await expect(note).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Trash (0)' })).toBeVisible();

  // Dragged out of the panel, it lands where it is dropped. Right-clicking the card closed the
  // trash (a click outside it does), so it is opened again.
  await remove();
  await page.getByRole('button', { name: 'Trash (1)' }).click();
  const canvas = page.getByRole('region', { name: 'Board canvas' });
  await panel
    .getByText('Keep me')
    .locator('xpath=ancestor::*[@draggable="true"]')
    .dragTo(canvas, {
      targetPosition: { x: 80, y: 60 },
    });
  await expect(note).toHaveCount(1);
  const at = (await note.boundingBox())!;
  const area = (await canvas.boundingBox())!;
  expect(Math.abs(at.x - area.x - 80)).toBeLessThan(10);

  await remove();
  await page.getByRole('button', { name: 'Trash (1)' }).click();
  await panel.getByRole('button', { name: 'Empty trash' }).click();
  await panel.getByRole('button', { name: 'Press again to delete for good' }).click();
  await expect(panel).toContainText('Deleted cards wait here.');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Trash (1)' })).toBeVisible();
});
