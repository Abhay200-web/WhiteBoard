import { expect, test } from '@playwright/test';

import { signInOwner } from './helpers';

// Phase D sketch card, through the real UI: add a sketch to a board, draw two strokes in two
// colours, finish, and check they are still there after a reload (saved on the Host).
// Runs after smoke50-time.spec.ts.
test.describe.configure({ mode: 'serial' });

test('a sketch keeps its strokes after a reload', async ({ page }) => {
  test.setTimeout(120_000);
  await signInOwner(page);

  await page.getByRole('link', { name: 'Projects', exact: true }).click();
  await page.getByRole('link', { name: 'New project' }).click();
  await page.getByLabel('Project name').fill('Sketch story');
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByRole('heading', { name: 'Sketch story' })).toBeVisible();

  await page.getByRole('link', { name: 'Open board' }).click();
  await expect(page.getByLabel('Connection')).toHaveText('Live', { timeout: 15_000 });

  await page
    .getByRole('toolbar', { name: 'Add to board' })
    .getByRole('button', { name: 'Sketch' })
    .click();

  const surface = page.getByLabel('Sketch surface');
  await expect(surface).toBeVisible();
  const box = await surface.boundingBox();
  if (!box) throw new Error('the sketch surface has no size');

  const stroke = async (from: [number, number], to: [number, number]) => {
    await page.mouse.move(box.x + from[0], box.y + from[1]);
    await page.mouse.down();
    await page.mouse.move(box.x + to[0], box.y + to[1], { steps: 8 });
    await page.mouse.up();
  };
  await stroke([20, 30], [200, 60]);
  await expect(page.locator('svg[aria-label="Sketch surface"] path')).toHaveCount(1);
  await page.getByRole('button', { name: 'Pen #e53935' }).click();
  await stroke([30, 100], [180, 80]);
  await expect(page.locator('svg[aria-label="Sketch surface"] path')).toHaveCount(2);

  // Erase the first stroke by clicking on its middle (the line from (20,30) to (200,60)).
  await page.getByRole('button', { name: 'Erase' }).click();
  await page.mouse.click(box.x + 110, box.y + 45);
  await expect(page.locator('svg[aria-label="Sketch surface"] path')).toHaveCount(1);
  await page.getByRole('button', { name: 'Erase' }).click();

  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByLabel('Sketch surface')).toHaveCount(0);
  await expect(page.locator('svg[aria-label="Sketch"] path')).toHaveCount(1);

  await page.reload();
  await expect(page.getByLabel('Connection')).toHaveText('Live', { timeout: 15_000 });
  await expect(page.locator('svg[aria-label="Sketch"] path')).toHaveCount(1);
});
