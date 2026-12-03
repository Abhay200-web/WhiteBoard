import { expect, test } from '@playwright/test';

import { signInOwner } from './helpers';

// A note with formatting: bold and a bullet list are kept, shown on the card, followed live in a
// second window, and still there after a reload. Runs after smoke36-move-card.spec.ts.
test('write a formatted note and see it live in a second window', async ({ page, context }) => {
  await signInOwner(page);
  await page.getByRole('link', { name: 'Projects', exact: true }).click();
  await page.getByRole('link', { name: 'New project' }).click();
  await page.getByLabel('Project name').fill('Rich notes');
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByRole('heading', { name: 'Rich notes' })).toBeVisible();
  await page.getByRole('link', { name: 'Open board' }).click();
  await expect(page.getByLabel('Connection')).toHaveText('Live', { timeout: 15_000 });

  await page.getByRole('button', { name: 'Note', exact: true }).click();
  const box = page.getByRole('textbox', { name: 'Note text' });
  await expect(box).toBeFocused();
  await page.keyboard.type('Plan');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Bold', exact: true }).click();
  await expect(box).toBeFocused();
  await page.keyboard.type('Urgent');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Bullet list', exact: true }).click();
  await expect(box).toBeFocused();
  await page.keyboard.type('Sketch');
  await page.keyboard.press('Escape');
  await expect(box).toHaveCount(0);

  const note = page.locator('[data-item]');
  await expect(note.locator('strong')).toHaveText('Urgent');
  await expect(note.locator('li')).toContainText('Sketch');
  await expect(note.locator('ul')).toHaveCSS('list-style-type', 'disc');

  const other = await context.newPage();
  await other.goto(page.url());
  const seen = other.locator('[data-item]');
  await expect(seen.locator('strong')).toHaveText('Urgent', { timeout: 15_000 });

  // A change made here shows on the card already on screen there.
  await note.dblclick();
  await expect(box).toBeFocused();
  await page.keyboard.type(' today');
  await page.keyboard.press('Escape');
  await expect(seen).toContainText('today', { timeout: 15_000 });

  await page.reload();
  await expect(note.locator('strong')).toHaveText('Urgent', { timeout: 15_000 });
  await expect(note).toContainText('today');
});
