import { expect, test } from '@playwright/test';

import { signInOwner } from './helpers';

// Phase C step 6, document card, through the real UI against a real Host: a document is added
// from the toolbar, written in its dialog, shows its title and word count on the board, and its
// text is still there after a reload. Runs after smoke18-board-templates.spec.ts.
test.describe.configure({ mode: 'serial' });

test('a document card keeps its title and text, and shows the word count', async ({ page }) => {
  test.setTimeout(120_000);
  await signInOwner(page);
  await page.getByRole('link', { name: 'Projects', exact: true }).click();
  await page.getByRole('link', { name: 'New project' }).click();
  await page.getByLabel('Project name').fill('Document story');
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByRole('heading', { name: 'Document story' })).toBeVisible();
  await page.getByRole('link', { name: 'Open board' }).click();
  await expect(page.getByLabel('Connection')).toHaveText('Live', { timeout: 15_000 });

  // A new document opens straight away in its dialog.
  await page.getByRole('button', { name: 'Document', exact: true }).click();
  // Its name follows the title, so it is found as the only open dialog.
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Title').fill('Brand brief');
  await dialog.getByRole('textbox', { name: 'Document text' }).click();
  await page.keyboard.type('Logo ideas for the spring launch');
  await expect(dialog).toContainText('6 words');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);

  // The card shows its title and count, and both survive a reload.
  await expect(page.getByText('Brand brief', { exact: true })).toBeVisible();
  await expect(page.getByText('6 words', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Connection')).toHaveText('Live', { timeout: 15_000 });
  await expect(page.getByText('6 words', { exact: true })).toBeVisible({ timeout: 15_000 });

  // Double-click reopens the text.
  await page.locator('[data-item]').filter({ hasText: 'Brand brief' }).dblclick();
  const reopened = page.getByRole('dialog', { name: 'Brand brief' });
  await expect(reopened.getByRole('textbox', { name: 'Document text' })).toContainText(
    'Logo ideas for the spring launch',
  );
  await page.keyboard.press('Escape');
});
