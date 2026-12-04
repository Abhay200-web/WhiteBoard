import { expect, test, type Locator } from '@playwright/test';

import { signInOwner } from './helpers';

// A card is given a colour and locked from its right-click menu; locked, it does not move, resize
// or go to the trash, and it stays so after a reload. Runs after smoke44-align-connect.spec.ts.
const box = async (what: Locator) => (await what.boundingBox())!;

test('colour a card and lock it in place', async ({ page }) => {
  await signInOwner(page);
  await page.getByRole('link', { name: 'Projects', exact: true }).click();
  await page.getByRole('link', { name: 'New project' }).click();
  await page.getByLabel('Project name').fill('Colour and lock');
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByRole('heading', { name: 'Colour and lock' })).toBeVisible();
  await page.getByRole('link', { name: 'Open board' }).click();
  await expect(page.getByLabel('Connection')).toHaveText('Live', { timeout: 15_000 });

  const items = page.locator('[data-item]');
  const canvas = await box(page.getByRole('region', { name: 'Board canvas' }));
  await page.mouse.dblclick(canvas.x + 200, canvas.y + 150);
  await page.getByLabel('Note text').fill('Keep me');
  await page.getByText('Drag the background').click();
  const note = items.filter({ hasText: 'Keep me' });

  await note.click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Colour Teal' }).click();
  await expect(note.locator('[data-tint="#1f9fa6"]')).toBeVisible();
  await note.click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Lock position' }).click();
  await expect(note.getByRole('img', { name: 'Locked' })).toBeVisible();

  const before = await box(note);
  await page.mouse.move(before.x + 60, before.y + 60);
  await page.mouse.down();
  await page.mouse.move(before.x + 300, before.y + 160, { steps: 5 });
  await page.mouse.up();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Delete');
  await expect(page.getByLabel('Resize')).toHaveCount(0);

  await page.reload();
  await expect(page.getByLabel('Connection')).toHaveText('Live', { timeout: 15_000 });
  await expect(note.locator('[data-tint="#1f9fa6"]')).toBeVisible();
  const after = await box(note);
  expect(after.x).toBeCloseTo(before.x, 0);
  expect(after.y).toBeCloseTo(before.y, 0);

  await note.click({ button: 'right' });
  await expect(page.getByRole('menuitem', { name: 'Move to trash' })).toBeDisabled();
  await page.getByRole('menuitem', { name: 'Unlock position' }).click();
  await note.click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Move to trash' }).click();
  await expect(items).toHaveCount(0);
});
