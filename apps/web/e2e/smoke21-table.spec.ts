import { expect, test } from '@playwright/test';

import { signInOwner } from './helpers';

// Phase C step 6, polish: a table card on a board. Tab moves between cells, the row and column
// buttons grow the grid, Escape saves the whole table, and the grid stops at 20 rows and 10
// columns. The saved values and the limits are checked again after a reload.
// Runs after smoke20-board-cards.spec.ts.
test.describe.configure({ mode: 'serial' });

test('a table card: Tab between cells, grow to the limits, Escape saves, reload keeps it', async ({
  page,
}) => {
  test.setTimeout(180_000);
  await signInOwner(page);
  await page.getByRole('link', { name: 'Projects', exact: true }).click();
  await page.getByRole('link', { name: 'New project' }).click();
  await page.getByLabel('Project name').fill('Table card');
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByRole('heading', { name: 'Table card' })).toBeVisible();
  await page.getByRole('link', { name: 'Open board' }).click();
  await expect(page.getByLabel('Connection')).toHaveText('Live', { timeout: 15_000 });

  // A new table is 3 x 3 and opens for editing; Tab moves from cell to cell.
  await page.getByRole('button', { name: 'Table', exact: true }).click();
  await page.getByLabel('Row 1, column 1').fill('A1');
  await page.keyboard.press('Tab');
  await expect(page.getByLabel('Row 1, column 2')).toBeFocused();
  await page.keyboard.type('B1');
  await page.keyboard.press('Tab');
  await expect(page.getByLabel('Row 1, column 3')).toBeFocused();
  await page.keyboard.type('C1');

  // Add a row and a column; the new cells are empty and can be typed in.
  await page.getByRole('button', { name: 'Add row', exact: true }).click();
  await page.getByRole('button', { name: 'Add column', exact: true }).click();
  await expect(page.getByLabel('Row 4, column 4')).toHaveValue('');
  await page.getByLabel('Row 4, column 4').fill('D4');

  // Escape saves the table and leaves the editor.
  await page.getByLabel('Row 4, column 4').press('Escape');
  await expect(page.getByLabel('Row 4, column 4')).toHaveCount(0);
  await page.reload();
  await expect(page.getByLabel('Connection')).toHaveText('Live', { timeout: 15_000 });
  const table = page.locator('[data-item]').filter({ has: page.locator('table') });
  await expect(table).toContainText('A1');
  await expect(table).toContainText('D4');

  // Reopen and grow to the limits: 20 rows and 10 columns, then the buttons do nothing.
  await table.dblclick();
  await expect(page.getByLabel('Row 1, column 1')).toHaveValue('A1');
  for (let i = 0; i < 17; i += 1) {
    await page.getByRole('button', { name: 'Add row', exact: true }).click();
  }
  await expect(page.getByLabel('Row 20, column 1')).toBeVisible();
  await page.getByRole('button', { name: 'Add row', exact: true }).click();
  await expect(page.getByLabel('Row 21, column 1')).toHaveCount(0);

  for (let i = 0; i < 6; i += 1) {
    await page.getByRole('button', { name: 'Add column', exact: true }).click();
  }
  await expect(page.getByLabel('Row 1, column 10')).toBeVisible();
  await page.getByRole('button', { name: 'Add column', exact: true }).click();
  await expect(page.getByLabel('Row 1, column 11')).toHaveCount(0);
  await page.getByLabel('Row 20, column 10').press('Escape');

  // After a reload the grid still has the limit size and the earlier values.
  await page.reload();
  await expect(page.getByLabel('Connection')).toHaveText('Live', { timeout: 15_000 });
  const grown = page.locator('[data-item]').filter({ has: page.locator('table') });
  await expect(grown.locator('tbody tr')).toHaveCount(20);
  await expect(grown.locator('tbody tr').first().locator('td')).toHaveCount(10);
  await expect(grown).toContainText('A1');
  await expect(grown).toContainText('D4');
});
