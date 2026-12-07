import { expect, test } from '@playwright/test';

import { signInOwner } from './helpers';

// Google Drive, through the real UI, before the company has connected a key: the owner sees the
// Drive card on Settings > Host, and the board's Drive picker explains that Drive is not connected.
// Runs after smoke52-column-colour.spec.ts.
test.describe.configure({ mode: 'serial' });

test('the Drive card asks for a key, and the board picker says Drive is not connected yet', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await signInOwner(page);

  await page.getByRole('link', { name: 'Settings' }).click();
  await page.getByRole('link', { name: 'Host' }).click();
  await expect(page.getByRole('heading', { name: 'Google Drive' })).toBeVisible();
  await expect(page.getByText('Not connected yet.')).toBeVisible();
  await expect(page.getByLabel('Service account key file')).toBeVisible();

  await page.getByRole('link', { name: 'Projects', exact: true }).click();
  await page.getByRole('link', { name: 'New project' }).click();
  await page.getByLabel('Project name').fill('Drive story');
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByRole('heading', { name: 'Drive story' })).toBeVisible();
  await page.getByRole('link', { name: 'Open board' }).click();
  await expect(page.getByLabel('Connection')).toHaveText('Live', { timeout: 15_000 });

  await page
    .getByRole('toolbar', { name: 'Add to board' })
    .getByRole('button', { name: 'Drive' })
    .click();
  await expect(page.getByRole('dialog', { name: 'Add from Google Drive' })).toBeVisible();
  await expect(page.getByRole('alert')).toContainText('Google Drive is not connected yet');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Add from Google Drive' })).toHaveCount(0);
});
