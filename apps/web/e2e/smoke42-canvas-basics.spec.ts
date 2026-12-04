import { expect, test } from '@playwright/test';

import { signInOwner } from './helpers';

// The empty board: a double-click writes a note there, the right-click menu adds cards, selects
// everything and hides the dot grid. Runs after smoke41-board-trash.spec.ts.
test('double-click and right-click on the empty board', async ({ page }) => {
  await signInOwner(page);
  await page.getByRole('link', { name: 'Projects', exact: true }).click();
  await page.getByRole('link', { name: 'New project' }).click();
  await page.getByLabel('Project name').fill('Empty board');
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByRole('heading', { name: 'Empty board' })).toBeVisible();
  await page.getByRole('link', { name: 'Open board' }).click();
  await expect(page.getByLabel('Connection')).toHaveText('Live', { timeout: 15_000 });

  const canvas = page.getByRole('region', { name: 'Board canvas' });
  const area = (await canvas.boundingBox())!;
  const items = page.locator('[data-item]');
  const dots = () => canvas.evaluate((el) => getComputedStyle(el).backgroundImage);
  expect(await dots()).toContain('radial-gradient');

  // A double-click writes a note where it was made.
  await page.mouse.dblclick(area.x + 200, area.y + 150);
  await page.getByLabel('Note text').fill('Right here');
  await page.getByText('Drag the background').click();
  const note = (await items.filter({ hasText: 'Right here' }).boundingBox())!;
  expect(Math.abs(note.x + note.width / 2 - (area.x + 200))).toBeLessThan(8);
  expect(Math.abs(note.y + note.height / 2 - (area.y + 150))).toBeLessThan(8);

  // The menu on the empty board adds a card at that spot.
  const menu = page.getByRole('menu', { name: 'Board actions' });
  await page.mouse.click(area.x + 600, area.y + 200, { button: 'right' });
  await menu.getByRole('menuitem', { name: 'New to-do list' }).click();
  await expect(items).toHaveCount(2);
  await page.getByText('Drag the background').click();

  // Everything selected goes to the trash together.
  await page.mouse.click(area.x + 400, area.y + 400, { button: 'right' });
  await menu.getByRole('menuitem', { name: 'Select all' }).click();
  await page.keyboard.press('Delete');
  await expect(items).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Trash (2)' })).toBeVisible();

  // The grid is turned off for the board, and stays off after a reload.
  await page.mouse.click(area.x + 400, area.y + 200, { button: 'right' });
  await menu.getByRole('menuitem', { name: 'Hide grid' }).click();
  await expect.poll(dots).toBe('none');
  await page.reload();
  await expect(page.getByLabel('Connection')).toHaveText('Live', { timeout: 15_000 });
  await expect.poll(dots).toBe('none');
});
