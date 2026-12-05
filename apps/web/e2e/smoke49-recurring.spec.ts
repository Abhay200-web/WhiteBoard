import { expect, test } from '@playwright/test';

import { signInOwner } from './helpers';

// Phase D step D.6, repeating tasks, through the real UI: a task set to repeat weekly is marked
// Done, and a copy waits in To do with its due date a week later. Runs after smoke48-timeline.spec.ts.
test.describe.configure({ mode: 'serial' });

test('a finished weekly task leaves its next copy in To do, a week later', async ({ page }) => {
  test.setTimeout(120_000);
  await signInOwner(page);

  await page.getByRole('link', { name: 'Projects', exact: true }).click();
  await page.getByRole('link', { name: 'New project' }).click();
  await page.getByLabel('Project name').fill('Recurring story');
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByRole('heading', { name: 'Recurring story' })).toBeVisible();

  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const dueIn = (days: number) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, 12);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T12:00`;
  };

  await page.getByLabel('New task title').fill('Weekly report');
  await page.getByRole('button', { name: 'Add task' }).click();
  await page.getByRole('button', { name: 'Weekly report', exact: true }).click();
  // Each change is saved before the next one is made, so the copy sees all of them.
  const saved = () => page.waitForResponse((r) => r.request().method() === 'PATCH');
  let wait = saved();
  await page.getByLabel('Due').fill(dueIn(1));
  await page.getByLabel('Due').evaluate((el) => (el as HTMLInputElement).blur());
  await wait;
  wait = saved();
  await page.getByLabel('Repeats').selectOption({ label: 'Every week' });
  await wait;
  wait = saved();
  await page.getByLabel('Status', { exact: true }).selectOption({ label: 'Done' });
  await wait;
  await page.getByRole('button', { name: 'Close' }).click();

  // The finished task stays under Done; the copy is under To do, a week after the original due date.
  const todo = page.locator('section[aria-label="To do"]');
  await expect(todo.getByRole('button', { name: 'Weekly report', exact: true })).toBeVisible();
  await expect(todo).toContainText('Every week');
  await todo.getByRole('button', { name: 'Weekly report', exact: true }).click();
  await expect(page.getByLabel('Due')).toHaveValue(dueIn(8));
  await expect(page.getByLabel('Repeats')).toHaveValue('weekly');
  await page.getByRole('button', { name: 'Close' }).click();
});
