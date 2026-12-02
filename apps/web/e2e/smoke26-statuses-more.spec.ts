import { expect, test } from '@playwright/test';

import { signInOwner } from './helpers';

// Phase C step 6, phase 2 (custom statuses): a status gets a colour that shows on its column,
// and deleting a status first asks where its tasks go. Here the only "To do" status goes after a
// second "To do" status takes its task, so the task is kept. Runs after smoke25-document-page.spec.ts.
test.describe.configure({ mode: 'serial' });

test('a status gets a colour, and its task moves to the status chosen when it is deleted', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await signInOwner(page);

  await page.getByRole('link', { name: 'Projects', exact: true }).click();
  await page.getByRole('link', { name: 'New project' }).click();
  await page.getByLabel('Project name').fill('Colour story');
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByRole('heading', { name: 'Colour story' })).toBeVisible();

  // A task in the first "To do" status.
  await page.getByLabel('New task title').fill('Poster');
  await page.getByRole('button', { name: 'Add task' }).click();
  await expect(page.getByRole('button', { name: 'Poster' })).toBeVisible();

  // A second "To do" status, in teal: the column shows a dot of that colour.
  await page.getByRole('button', { name: 'Board', exact: true }).click();
  await page.getByLabel('New status', { exact: true }).fill('Backlog');
  await page.getByLabel('Behaves like', { exact: true }).selectOption({ label: 'To do' });
  await page.getByLabel('Colour', { exact: true }).selectOption({ label: 'Teal' });
  await page.getByRole('button', { name: 'Add status' }).click();
  const backlog = page.getByRole('region', { name: 'Backlog' });
  await expect(backlog).toBeVisible();
  await expect(backlog.getByTestId('status-dot')).toHaveCSS(
    'background-color',
    'rgb(31, 159, 166)',
  );

  // Deleting the first "To do" asks where its tasks go; Backlog keeps the poster.
  const statuses = page.getByRole('list', { name: 'Task statuses' });
  await statuses.getByRole('button', { name: 'Delete To do' }).click();
  await page.getByLabel('Move the tasks of To do to').selectOption({ label: 'Backlog' });
  await page.getByRole('button', { name: 'Confirm delete To do' }).click();
  await expect(page.getByRole('region', { name: 'To do' })).toHaveCount(0);
  await expect(backlog.getByRole('button', { name: 'Poster' })).toBeVisible();
});
