import { expect, test } from '@playwright/test';

import { signInOwner, openProjects } from './helpers';

// A manager pins a task from its drawer: it moves to the top of its status in the list and on
// the kanban, shows "Pinned", and goes back to its place when unpinned. Runs after
// smoke55-video.spec.ts.
test('a pinned task stays at the top of its status', async ({ page }) => {
  await signInOwner(page);
  await openProjects(page);
  await page.getByRole('link', { name: 'New project' }).click();
  await page.getByLabel('Project name').fill('Pinned story');
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByRole('heading', { name: 'Pinned story' })).toBeVisible();

  for (const title of ['First task', 'Second task', 'Team rules']) {
    await page.getByLabel('New task title').fill(title);
    await page.getByRole('button', { name: 'Add task' }).click();
    await expect(page.getByRole('button', { name: title, exact: true })).toBeVisible();
  }
  const todo = page.locator('section[aria-label="To do"]');
  const titles = () => todo.locator('li > button').allTextContents();
  await expect.poll(titles).toEqual(['First task', 'Second task', 'Team rules']);

  await page.getByRole('button', { name: 'Team rules', exact: true }).click();
  const saved = page.waitForResponse((r) => r.request().method() === 'PATCH');
  // The box follows the Host: it turns on once the change is saved.
  await page.getByLabel('Pin to the top').click();
  await saved;
  await expect(page.getByLabel('Pin to the top')).toBeChecked();
  await page.getByRole('button', { name: 'Close' }).click();

  await expect.poll(titles).toEqual(['Team rules', 'First task', 'Second task']);
  await expect(todo.locator('li').first()).toContainText('Pinned');

  // The kanban puts it first in its column too.
  await page.getByRole('button', { name: 'Board', exact: true }).click();
  const column = page.locator('section').filter({ hasText: 'To do' }).last();
  await expect(column.getByRole('button').first()).toContainText('Team rules');

  // Kept after a reload; unpinned, it goes back below the others.
  await page.reload();
  await expect.poll(titles).toEqual(['Team rules', 'First task', 'Second task']);
  await page.getByRole('button', { name: 'Team rules', exact: true }).click();
  const unsaved = page.waitForResponse((r) => r.request().method() === 'PATCH');
  await page.getByLabel('Pin to the top').click();
  await unsaved;
  await expect(page.getByLabel('Pin to the top')).not.toBeChecked();
  await page.getByRole('button', { name: 'Close' }).click();
  await expect.poll(titles).toEqual(['First task', 'Second task', 'Team rules']);
});
