import { expect, test, type Locator } from '@playwright/test';

import { signInOwner } from './helpers';

// Several cards at once: align them and connect them from the right-click menu, and move them with
// the arrow keys. Runs after smoke43-paste-drop.spec.ts.
const box = async (what: Locator) => (await what.boundingBox())!;

test('align, connect and nudge selected cards', async ({ page }) => {
  await signInOwner(page);
  await page.getByRole('link', { name: 'Projects', exact: true }).click();
  await page.getByRole('link', { name: 'New project' }).click();
  await page.getByLabel('Project name').fill('Align and connect');
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByRole('heading', { name: 'Align and connect' })).toBeVisible();
  await page.getByRole('link', { name: 'Open board' }).click();
  await expect(page.getByLabel('Connection')).toHaveText('Live', { timeout: 15_000 });

  const items = page.locator('[data-item]');
  const canvas = await box(page.getByRole('region', { name: 'Board canvas' }));
  for (const [text, x, y] of [
    ['Left one', 150, 110],
    ['Right one', 750, 300],
  ] as const) {
    await page.mouse.dblclick(canvas.x + x, canvas.y + y);
    await page.getByLabel('Note text').fill(text);
    await page.getByText('Drag the background').click();
  }
  const first = items.filter({ hasText: 'Left one' });
  const second = items.filter({ hasText: 'Right one' });

  await first.click();
  await second.click({ modifiers: ['Shift'] });
  // The menu opened on one of them acts on both.
  await second.click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Align top' }).click();
  await expect.poll(async () => (await box(second)).y - (await box(first)).y).toBeCloseTo(0, 0);

  await first.click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Connect with arrows' }).click();
  const line = items.filter({ has: page.locator('svg line') });
  await expect(line).toHaveCount(1);

  // Both notes are still selected: the arrow keys move them, and the arrow follows.
  const before = await box(first);
  const lineBefore = await box(line);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Shift+ArrowDown');
  await expect.poll(async () => (await box(first)).y - before.y).toBeCloseTo(48, 0);
  await expect.poll(async () => (await box(line)).y - lineBefore.y).toBeCloseTo(48, 0);

  await second.click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Move to trash' }).click();
  await expect(items).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Trash (2)' })).toBeVisible();
});
