import { expect, test } from '@playwright/test';

import { signInOwner } from './helpers';

// Phase D step D.3, dependencies and the timeline, through the real UI: a task waits for another
// from the drawer, the timeline draws the bars and the arrow, a bar opens its task, and removing
// the link takes the arrow away. Runs after smoke47-theme.spec.ts.
test.describe.configure({ mode: 'serial' });

test('a task waits for another, the timeline shows it, and removing the link clears it', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await signInOwner(page);

  await page.getByRole('link', { name: 'Projects', exact: true }).click();
  await page.getByRole('link', { name: 'New project' }).click();
  await page.getByLabel('Project name').fill('Timeline story');
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByRole('heading', { name: 'Timeline story' })).toBeVisible();

  // Two tasks due today and tomorrow (local noon), so both sit on the timeline.
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const day = (offset: number) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, 12);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T12:00`;
  };
  // Sketch runs from two days ago to today; Ink has only a due date (tomorrow).
  for (const [title, start, due] of [
    ['Sketch', -2, 0],
    ['Ink', null, 1],
  ] as const) {
    await page.getByLabel('New task title').fill(title);
    await page.getByRole('button', { name: 'Add task' }).click();
    await page.getByRole('button', { name: title, exact: true }).click();
    if (start !== null) {
      await page.getByLabel('Start', { exact: true }).fill(day(start));
      await page.getByLabel('Start', { exact: true }).press('Tab');
    }
    await page.getByLabel('Due').fill(day(due));
    await page.getByLabel('Due').press('Tab');
    await page.getByRole('button', { name: 'Close' }).click();
  }

  // Ink waits for Sketch, from its drawer.
  await page.getByRole('button', { name: 'Ink', exact: true }).click();
  await page.getByLabel('Task to wait for').selectOption({ label: 'Sketch' });
  await page.getByRole('button', { name: 'Add link', exact: true }).click();
  const waits = page.getByRole('list', { name: 'Waits for' });
  await expect(waits).toContainText('Sketch');
  await page.getByRole('button', { name: 'Close' }).click();

  // The timeline: both bars, one arrow between them, and today's line.
  await page.getByRole('button', { name: 'Timeline', exact: true }).click();
  await expect(page.getByRole('button', { name: /^Sketch, / })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Ink, / })).toBeVisible();
  await expect(page.locator('svg line')).toHaveCount(1);
  await expect(page.getByTitle('Today')).toHaveCount(1);
  // The start date from the drawer makes Sketch's bar longer than Ink's one-day bar.
  const sketchBar = await page.getByRole('button', { name: /^Sketch, / }).boundingBox();
  const inkBar = await page.getByRole('button', { name: /^Ink, / }).boundingBox();
  expect(sketchBar!.width).toBeGreaterThan(inkBar!.width * 2);

  // A bar opens its task.
  await page.getByRole('button', { name: /^Ink, / }).click();
  await expect(page.getByRole('dialog').getByLabel('Title')).toHaveValue('Ink');
  await page.getByRole('button', { name: 'Remove Sketch' }).click();
  await expect(page.getByText('Nothing. This task can start at any time.')).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();

  // Without the link there is no arrow.
  await expect(page.locator('svg line')).toHaveCount(0);
});
