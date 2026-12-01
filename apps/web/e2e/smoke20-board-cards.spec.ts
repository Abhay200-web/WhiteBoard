import { expect, test } from '@playwright/test';

import { signInOwner } from './helpers';

// Phase C step 6, polish: every text card on a board (note, heading, colour, column, table) keeps
// its text after a reload, and a double-click on the card reopens its editor with that text. Each
// card is checked right after it is added, so it is the top card and the double-click lands on it.
// Runs after smoke19-document.spec.ts.
test.describe.configure({ mode: 'serial' });

test('every text card keeps its text, and a double-click reopens its editor', async ({ page }) => {
  test.setTimeout(180_000);
  await signInOwner(page);
  await page.getByRole('link', { name: 'Projects', exact: true }).click();
  await page.getByRole('link', { name: 'New project' }).click();
  await page.getByLabel('Project name').fill('Card edits');
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByRole('heading', { name: 'Card edits' })).toBeVisible();
  await page.getByRole('link', { name: 'Open board' }).click();
  await expect(page.getByLabel('Connection')).toHaveText('Live', { timeout: 15_000 });

  // Note
  await page.getByRole('button', { name: 'Note', exact: true }).click();
  await page.getByLabel('Note text').fill('Note kept');
  await page.keyboard.press('Escape');
  await page.reload();
  await expect(page.getByLabel('Connection')).toHaveText('Live', { timeout: 15_000 });
  await page.locator('[data-item]').filter({ hasText: 'Note kept' }).dblclick();
  await expect(page.getByLabel('Note text')).toHaveValue('Note kept');
  await page.keyboard.press('Escape');

  // Heading
  await page.getByRole('button', { name: 'Heading', exact: true }).click();
  await page.getByLabel('Heading text').fill('Heading kept');
  await page.keyboard.press('Escape');
  await page.reload();
  await expect(page.getByLabel('Connection')).toHaveText('Live', { timeout: 15_000 });
  await page.locator('[data-item]').filter({ hasText: 'Heading kept' }).dblclick();
  await expect(page.getByLabel('Heading text')).toHaveValue('Heading kept');
  await page.keyboard.press('Escape');

  // Colour
  await page.getByRole('button', { name: 'Colour', exact: true }).click();
  await page.getByLabel('Colour code').fill('#c0392b');
  await page.keyboard.press('Escape');
  await page.reload();
  await expect(page.getByLabel('Connection')).toHaveText('Live', { timeout: 15_000 });
  await page.locator('[data-item]').filter({ hasText: '#c0392b' }).dblclick();
  await expect(page.getByLabel('Colour code')).toHaveValue('#c0392b');
  await page.keyboard.press('Escape');

  // Column
  await page.getByRole('button', { name: 'Column', exact: true }).click();
  await page.getByLabel('Column title').fill('Column kept');
  await page.keyboard.press('Escape');
  await page.reload();
  await expect(page.getByLabel('Connection')).toHaveText('Live', { timeout: 15_000 });
  await page.locator('[data-item]').filter({ hasText: 'Column kept' }).dblclick();
  await expect(page.getByLabel('Column title')).toHaveValue('Column kept');
  await page.keyboard.press('Escape');

  // Table
  await page.getByRole('button', { name: 'Table', exact: true }).click();
  await page.getByLabel('Row 1, column 1').fill('Cell kept');
  await page.keyboard.press('Escape');
  await page.reload();
  await expect(page.getByLabel('Connection')).toHaveText('Live', { timeout: 15_000 });
  await page
    .locator('[data-item]')
    .filter({ has: page.locator('table') })
    .dblclick();
  await expect(page.getByLabel('Row 1, column 1')).toHaveValue('Cell kept');
  await page.keyboard.press('Escape');
});
