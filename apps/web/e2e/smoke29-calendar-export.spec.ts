import { readFileSync } from 'node:fs';

import { expect, test } from '@playwright/test';

import { signInOwner } from './helpers';

// Phase D, calendar export, through the real UI: a task with a due date is downloaded as a calendar
// file (.ics) from the project's task list, and the file holds that task as an event. Runs after
// smoke28-client-update.spec.ts.
test.describe.configure({ mode: 'serial' });

test('the project task list downloads a calendar file with the dated task', async ({ page }) => {
  test.setTimeout(120_000);
  await signInOwner(page);

  await page.getByRole('link', { name: 'Projects', exact: true }).click();
  await page.getByRole('link', { name: 'New project' }).click();
  await page.getByLabel('Project name').fill('Calendar story');
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByRole('heading', { name: 'Calendar story' })).toBeVisible();

  // A task, then a due date in its drawer.
  await page.getByLabel('New task title').fill('Poster');
  await page.getByRole('button', { name: 'Add task' }).click();
  await page.getByRole('button', { name: 'Poster' }).click();
  const drawer = page.getByRole('dialog', { name: 'Poster' });
  const due = new Date(Date.now() + 3 * 86_400_000);
  due.setHours(17, 0, 0, 0);
  const local = new Date(due.getTime() - due.getTimezoneOffset() * 60_000);
  await drawer.getByLabel('Due').fill(local.toISOString().slice(0, 16));
  await drawer.getByRole('button', { name: 'Close' }).click();

  // The download arrives under the project's name.
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Calendar file' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('Calendar story-tasks.ics');
  const ics = readFileSync((await download.path())!, 'utf8').replace(/\r\n /g, '');
  expect(ics.startsWith('BEGIN:VCALENDAR')).toBe(true);
  expect(ics).toContain('SUMMARY:Poster');
});
