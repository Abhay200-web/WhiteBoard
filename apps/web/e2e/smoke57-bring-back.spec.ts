import { expect, test } from '@playwright/test';

import { createInvite, join, signInOwner, openProjects } from './helpers';

// Someone removed from the workspace is brought back by a project's manager from the project's
// People card: they are on the project again and can sign in with their old password. Runs
// after smoke56-task-pin.spec.ts.
test('a removed person is brought back from a project’s People card', async ({ page, browser }) => {
  await signInOwner(page);
  const rex = await join(browser, await createInvite(page, 'member'), 'Rex', 'rex@return.test');

  await page.goto('/members');
  await page.getByRole('button', { name: 'Remove Rex' }).click();
  await page.getByRole('button', { name: 'Remove member' }).click();
  await expect(page.getByText('rex@return.test')).toHaveCount(0);
  await rex.page.reload();
  await expect(rex.page).toHaveURL(/\/login$/);

  await openProjects(page);
  await page.getByRole('link', { name: 'New project' }).click();
  await page.getByLabel('Project name').fill('Comeback');
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByRole('heading', { name: 'Comeback' })).toBeVisible();

  await page.getByLabel('Add a person').selectOption({ label: 'Rex · rex@return.test (member)' });
  await page.getByRole('button', { name: 'Bring back' }).click();
  const people = page.getByRole('list', { name: 'Project members' });
  await expect(people).toContainText('rex@return.test');

  // Rex signs in again with the old password and finds the project.
  await rex.page.getByLabel('Email').fill('rex@return.test');
  await rex.page.getByLabel('Password').fill('a-long-new-password');
  await rex.page.getByRole('button', { name: 'Sign in' }).click();
  await expect(rex.page.getByRole('heading', { name: 'Home' })).toBeVisible();
  await openProjects(rex.page);
  await expect(rex.page.getByRole('link', { name: 'Comeback' })).toBeVisible();
  await rex.context.close();
});
