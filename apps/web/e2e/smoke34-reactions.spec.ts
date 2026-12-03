import { expect, test } from '@playwright/test';

import { createInvite, join, signInOwner } from './helpers';

// Reactions on a card: added from the right-click menu, counted across two people, taken back with
// a click on the chip, and still there after a reload. Runs after smoke33-presentation.spec.ts.
test('two people react to a card; a chip click takes mine back', async ({ page, browser }) => {
  await signInOwner(page);
  const mia = await join(browser, await createInvite(page, 'member'), 'Mia', 'mia@react.test');

  await mia.page.getByRole('link', { name: 'Projects', exact: true }).click();
  await mia.page.getByRole('link', { name: 'New project' }).click();
  await mia.page.getByLabel('Project name').fill('Reactions');
  await mia.page.getByRole('button', { name: 'Create project' }).click();
  await expect(mia.page.getByRole('heading', { name: 'Reactions' })).toBeVisible();
  await mia.page.getByRole('link', { name: 'Open board' }).click();
  await expect(mia.page.getByLabel('Connection')).toHaveText('Live', { timeout: 15_000 });

  await mia.page.getByRole('button', { name: 'Note', exact: true }).click();
  await mia.page.getByLabel('Note text').fill('Logo v1');
  await mia.page.getByText('Drag the background').click();
  await mia.page.getByText('Logo v1').click({ button: 'right' });
  await mia.page.getByRole('menuitem', { name: 'React 👍' }).click();
  const mine = mia.page.getByRole('button', { name: '👍 1' });
  await expect(mine).toHaveAttribute('aria-pressed', 'true');

  // The owner sees it and joins in with a click on the chip.
  await page.goto(mia.page.url());
  const chip = page.getByRole('button', { name: '👍 1' });
  await expect(chip).toHaveAttribute('aria-pressed', 'false', { timeout: 15_000 });
  await chip.click();
  await expect(mia.page.getByRole('button', { name: '👍 2' })).toBeVisible({ timeout: 15_000 });

  // A second click takes it back.
  await page.getByRole('button', { name: '👍 2' }).click();
  await expect(mia.page.getByRole('button', { name: '👍 1' })).toBeVisible({ timeout: 15_000 });

  await mia.page.reload();
  await expect(mine).toBeVisible({ timeout: 15_000 });
  await mine.click();
  await expect(mia.page.getByRole('group', { name: 'Reactions' })).toHaveCount(0);

  await mia.context.close();
});
