import { expect, test } from '@playwright/test';

import { signInOwner } from './helpers';

// Phase C step 6, phase 2 (board templates): a new project's main board starts from a template
// chosen on the New project page, and a template can be applied to a board that already has cards
// (the cards it replaces go, the child boards stay). Both survive a reload. Runs after
// smoke23-settings.spec.ts.
test.describe.configure({ mode: 'serial' });

test('a project starts from a template, and a template replaces a board’s cards', async ({
  page,
}) => {
  test.setTimeout(180_000);
  await signInOwner(page);
  await page.getByRole('link', { name: 'Projects', exact: true }).click();
  await page.getByRole('link', { name: 'New project' }).click();
  await page.getByLabel('Project name').fill('Start story');
  await page.getByLabel('Main board starts as').selectOption({ label: 'Brief' });
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByRole('heading', { name: 'Start story' })).toBeVisible();

  // The main board opens with the Brief template's notes.
  await page.getByRole('link', { name: 'Open board' }).click();
  await expect(page.getByLabel('Connection')).toHaveText('Live', { timeout: 15_000 });
  const goal = 'Goal: what should this work change?';
  await expect(page.getByText(goal, { exact: true })).toBeVisible();

  // Apply the Retrospective template: its columns replace the notes.
  await page.getByRole('button', { name: 'Apply template', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Apply a template' });
  await dialog.getByRole('radio', { name: /Retrospective/ }).click();
  await dialog.getByRole('button', { name: 'Replace cards' }).click();
  await expect(page.getByText('Went well', { exact: true })).toBeVisible();
  await expect(page.getByText(goal, { exact: true })).toHaveCount(0);

  // The change is kept: a reload shows the new cards and not the old ones.
  await page.reload();
  await expect(page.getByLabel('Connection')).toHaveText('Live', { timeout: 15_000 });
  await expect(page.getByText('Went well', { exact: true })).toBeVisible();
  await expect(page.getByText(goal, { exact: true })).toHaveCount(0);
});
