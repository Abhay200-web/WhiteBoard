import { expect, test } from '@playwright/test';

import { signInOwner, openProjects } from './helpers';

// A note with formatting: bold, a text colour and a bullet list are kept, shown on the card, followed live in a
// second window, and still there after a reload. While a note is written, the board's left toolbar holds its
// text tools, as in Milanote. Runs after smoke36-move-card.spec.ts.
test('write a formatted note and see it live in a second window', async ({ page, context }) => {
  await signInOwner(page);
  await openProjects(page);
  await page.getByRole('link', { name: 'New project' }).click();
  await page.getByLabel('Project name').fill('Rich notes');
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByRole('heading', { name: 'Rich notes' })).toBeVisible();
  await page.getByRole('link', { name: 'Open board' }).click();
  await expect(page.getByLabel('Connection')).toHaveText('Live', { timeout: 15_000 });

  await page.getByRole('button', { name: 'Note', exact: true }).click();
  const box = page.getByRole('textbox', { name: 'Note text' });
  await expect(box).toBeFocused();
  const addTools = page.getByRole('toolbar', { name: 'Add to board' });
  await expect(addTools).toHaveCount(0);
  await expect(page.getByRole('toolbar', { name: 'Formatting' })).toHaveAttribute(
    'aria-orientation',
    'vertical',
  );
  await page.keyboard.type('Plan');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Bold', exact: true }).click();
  await expect(box).toBeFocused();
  await page.keyboard.type('Urgent');
  await page.getByRole('button', { name: 'Text style', exact: true }).click();
  await page.getByRole('button', { name: 'Red', exact: true }).click();
  await expect(box).toBeFocused();
  await page.keyboard.type(' now');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Bullet list', exact: true }).click();
  await expect(box).toBeFocused();
  await page.keyboard.type('Sketch');
  await page.keyboard.press('Escape');
  await expect(box).toHaveCount(0);

  const note = page.locator('[data-item]');
  await expect(note.locator('strong')).toHaveText(['Urgent', 'now']);
  await expect(note.locator('span[style*="color"]')).toHaveText('now');
  await expect(note.locator('span[style*="color"]')).toHaveCSS('color', 'rgb(245, 41, 41)');
  await expect(note.locator('li')).toContainText('Sketch');
  await expect(note.locator('ul')).toHaveCSS('list-style-type', 'disc');

  const other = await context.newPage();
  await other.goto(page.url());
  const seen = other.locator('[data-item]');
  await expect(seen.locator('strong')).toHaveText(['Urgent', 'now'], { timeout: 15_000 });
  await expect(seen.locator('span[style*="color"]')).toHaveText('now');

  await expect(addTools).toBeVisible();

  // A change made here shows on the card already on screen there. Back ends the writing too.
  await note.dblclick();
  await expect(box).toBeFocused();
  await page.keyboard.type(' today');
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(box).toHaveCount(0);
  await expect(addTools).toBeVisible();
  await expect(seen).toContainText('today', { timeout: 15_000 });

  await page.reload();
  await expect(note.locator('strong')).toHaveText(['Urgent', 'now'], { timeout: 15_000 });
  await expect(note.locator('span[style*="color"]')).toHaveText('now');
  await expect(note).toContainText('today');
});
