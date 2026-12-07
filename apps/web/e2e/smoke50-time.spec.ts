import { expect, test } from '@playwright/test';

import { signInOwner } from './helpers';

// Phase D, time tracking, through the real UI: start and stop a timer on a task, and starting one
// on a second task stops the first. Runs after smoke49-recurring.spec.ts.
test.describe.configure({ mode: 'serial' });

test('a timer runs on one task at a time and the log keeps each run', async ({ page }) => {
  test.setTimeout(120_000);
  await signInOwner(page);

  await page.getByRole('link', { name: 'Projects', exact: true }).click();
  await page.getByRole('link', { name: 'New project' }).click();
  await page.getByLabel('Project name').fill('Time story');
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByRole('heading', { name: 'Time story' })).toBeVisible();

  for (const title of ['Sketch time', 'Ink time']) {
    await page.getByLabel('New task title').fill(title);
    await page.getByRole('button', { name: 'Add task' }).click();
    await expect(page.getByRole('button', { name: title, exact: true })).toBeVisible();
  }

  const timeEntries = page.getByRole('list', { name: 'Time entries' });

  await page.getByRole('button', { name: 'Sketch time', exact: true }).click();
  let wait = page.waitForResponse((r) => r.url().endsWith('/time/start') && r.ok());
  await page.getByRole('button', { name: 'Start timer' }).click();
  await wait;
  await expect(timeEntries).toContainText('running');
  await page.getByRole('button', { name: 'Close' }).click();

  // Starting a timer on Ink stops the one running on Sketch.
  await page.getByRole('button', { name: 'Ink time', exact: true }).click();
  wait = page.waitForResponse((r) => r.url().endsWith('/time/start') && r.ok());
  await page.getByRole('button', { name: 'Start timer' }).click();
  await wait;
  await expect(timeEntries).toContainText('running');
  await page.getByRole('button', { name: 'Close' }).click();

  await page.getByRole('button', { name: 'Sketch time', exact: true }).click();
  await expect(timeEntries).not.toContainText('running');
  await expect(timeEntries).toContainText('under a minute');
  await expect(page.getByText('Logged under a minute')).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();
});
