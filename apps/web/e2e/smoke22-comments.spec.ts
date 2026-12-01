import { expect, test } from '@playwright/test';

import { createInvite, join, signInOwner } from './helpers';

// Phase C step 6, polish: a comment card on a board. The manager posts a reply, then edits it to
// @-mention a freelancer; the freelancer's bell gets a board mention that opens the board, and the
// edited reply is there. Runs after smoke21-table.spec.ts.
test.describe.configure({ mode: 'serial' });

test('an edited reply that mentions someone tells them, and their bell opens the board', async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000);
  await signInOwner(page);
  const lev = await join(browser, await createInvite(page, 'guest'), 'Lev', 'lev@free.test');

  await page.getByRole('link', { name: 'Projects', exact: true }).click();
  await page.getByRole('link', { name: 'New project' }).click();
  await page.getByLabel('Project name').fill('Reply talk');
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByRole('heading', { name: 'Reply talk' })).toBeVisible();
  await page.getByLabel('Add a person').selectOption({ label: 'Lev (freelancer)' });
  await page.getByRole('button', { name: 'Add to project' }).click();
  await expect(page.getByRole('list', { name: 'Project members' })).toContainText('Lev');

  // The owner adds a comment card and posts a reply with no mention.
  await page.getByRole('link', { name: 'Open board' }).click();
  await expect(page.getByLabel('Connection')).toHaveText('Live', { timeout: 15_000 });
  await page.getByRole('button', { name: 'Comment', exact: true }).click();
  await page.getByLabel('Reply', { exact: true }).fill('First thought');
  await page.getByRole('button', { name: 'Reply', exact: true }).click();
  await expect(page.getByText('First thought', { exact: true })).toBeVisible();

  // The owner edits that reply and @-mentions Lev. The picker inserts the name.
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  const editBox = page.getByLabel('Edit reply');
  await editBox.fill('');
  await editBox.pressSequentially('Please check this, @Lev');
  await page.getByRole('button', { name: '@Lev', exact: true }).click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Please check this, @Lev')).toBeVisible();
  await expect(page.getByText('(edited)')).toBeVisible();

  // Lev's bell has the board mention; clicking it opens the board with the edited reply.
  await lev.page.getByRole('link', { name: 'Projects', exact: true }).click();
  await expect(lev.page.getByRole('button', { name: /^Notifications, \d+ unread$/ })).toBeVisible({
    timeout: 15_000,
  });
  await lev.page.getByRole('button', { name: /^Notifications, \d+ unread$/ }).click();
  const bell = lev.page.getByRole('region', { name: 'Notifications' });
  await expect(bell).toContainText('mentioned you on a board');
  await bell.getByRole('button', { name: /mentioned you on a board/ }).click();
  await expect(lev.page).toHaveURL(/\/boards\//);
  await expect(lev.page.getByLabel('Connection')).toHaveText('Live', { timeout: 15_000 });
  await expect(lev.page.getByText('Please check this, @Lev')).toBeVisible();

  await lev.context.close();
});
