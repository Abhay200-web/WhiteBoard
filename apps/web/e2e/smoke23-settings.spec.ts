import { expect, test } from '@playwright/test';

import { createInvite, join, signInOwner } from './helpers';

// Phase C step 6, phase 2 (full settings), through the real UI: a member changes her name and
// sign-in email, is refused an email someone else uses, picks the template new boards start from
// and the hour the daily summary is sent from. Each value is still there after a reload, and the
// default template is the one the New board dialog starts on. Runs after smoke22-comments.spec.ts.
test.describe.configure({ mode: 'serial' });

test('settings save, survive a reload, and the default template starts new boards', async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000);
  await signInOwner(page);
  const vera = await join(browser, await createInvite(page, 'member'), 'Vera', 'vera@studio.test');

  // Name and email. The owner's email is taken, so it is refused and nothing changes.
  await vera.page.goto('/settings/account');
  await vera.page.getByLabel('Display name').fill('Vera Lind');
  await vera.page.getByLabel('Email').fill('owner@studio.test');
  await vera.page.getByRole('button', { name: 'Save profile' }).click();
  await expect(vera.page.getByText('Another person already uses that email')).toBeVisible();

  await vera.page.getByLabel('Email').fill('vera.lind@studio.test');
  await vera.page.getByRole('button', { name: 'Save profile' }).click();
  await expect(vera.page.getByText('Profile saved.')).toBeVisible();
  await vera.page.reload();
  await expect(vera.page.getByLabel('Display name')).toHaveValue('Vera Lind');
  await expect(vera.page.getByLabel('Email')).toHaveValue('vera.lind@studio.test');

  // The default template for new boards: saved at once, and kept after a reload.
  const savedTemplate = vera.page.waitForResponse(
    (r) => r.url().endsWith('/me/board-settings') && r.request().method() === 'PUT',
  );
  await vera.page.getByLabel('Start new boards as').selectOption({ label: 'Moodboard' });
  expect((await savedTemplate).status()).toBe(200);
  await vera.page.reload();
  await expect(vera.page.getByLabel('Start new boards as')).toHaveValue('builtin:moodboard');

  // The hour the daily summary is sent from: saved at once, and kept after a reload.
  await vera.page.goto('/settings/notifications');
  const savedHour = vera.page.waitForResponse(
    (r) => r.url().endsWith('/me/notification-settings') && r.request().method() === 'PUT',
  );
  await vera.page.getByLabel('Send it from').selectOption('9');
  expect((await savedHour).status()).toBe(200);
  await vera.page.reload();
  await expect(vera.page.getByLabel('Send it from')).toHaveValue('9');

  // A new board in a project Vera is on starts on her default template.
  await page.getByRole('link', { name: 'Projects', exact: true }).click();
  await page.getByRole('link', { name: 'New project' }).click();
  await page.getByLabel('Project name').fill('Settings story');
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByRole('heading', { name: 'Settings story' })).toBeVisible();
  await page.getByLabel('Add a person').selectOption({ label: 'Vera Lind (member)' });
  await page.getByRole('button', { name: 'Add to project' }).click();
  await expect(page.getByRole('list', { name: 'Project members' })).toContainText('Vera Lind');

  await vera.page.getByRole('link', { name: 'Projects', exact: true }).click();
  await vera.page.getByRole('link', { name: /Settings story/ }).click();
  await vera.page.getByRole('link', { name: 'Open board' }).click();
  await expect(vera.page.getByLabel('Connection')).toHaveText('Live', { timeout: 15_000 });
  await vera.page.getByRole('button', { name: 'Board', exact: true }).click();
  const list = vera.page.getByRole('list', { name: 'Templates' });
  await expect(list.getByRole('radio', { name: /Moodboard/ })).toBeChecked();

  await vera.context.close();
});
