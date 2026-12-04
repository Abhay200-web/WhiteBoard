import { expect, test } from '@playwright/test';

import { signInOwner } from './helpers';

// The shortcut list on a board, and board keys staying quiet while text is being written in a
// document. Runs after smoke31-card-order.spec.ts.
test('? shows the shortcuts; Backspace in a document edits the text, not the board', async ({
  page,
}) => {
  await signInOwner(page);
  await page.getByRole('link', { name: 'Projects', exact: true }).click();
  await page.getByRole('link', { name: 'New project' }).click();
  await page.getByLabel('Project name').fill('Shortcut help');
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByRole('heading', { name: 'Shortcut help' })).toBeVisible();
  await page.getByRole('link', { name: 'Open board' }).click();
  await expect(page.getByLabel('Connection')).toHaveText('Live', { timeout: 15_000 });

  const help = page.getByRole('dialog', { name: 'Keyboard and mouse shortcuts' });
  await page.keyboard.press('?');
  await expect(help).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(help).toHaveCount(0);
  await page.getByRole('button', { name: 'Shortcuts', exact: true }).click();
  await expect(help).toBeVisible();
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Document', exact: true }).click();
  const text = page.getByRole('dialog').locator('[contenteditable="true"]');
  await text.click();
  await page.keyboard.type('Why?!');
  await page.keyboard.press('Backspace');
  await expect(text).toHaveText('Why?');
  await expect(help).toHaveCount(0);
  await expect(page.locator('[data-item]')).toHaveCount(1);
});
