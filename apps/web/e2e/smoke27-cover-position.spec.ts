import { expect, test } from '@playwright/test';

import { signInOwner } from './helpers';

// Phase C step 6, phase 2 (cover position): the two sliders set where a cover picture is centred
// when the project is created, the card and the page show it, and a change made in the edit
// dialog is kept after a reload. Runs after smoke26-statuses-more.spec.ts.
test.describe.configure({ mode: 'serial' });

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

test('the cover position is set at creation, shown on the card, and changed in the edit dialog', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await signInOwner(page);

  await page.getByRole('link', { name: 'Projects', exact: true }).click();
  await page.getByRole('link', { name: 'New project' }).click();
  await page.getByLabel('Project name').fill('Framed story');
  await page.getByLabel(/Choose a file/).setInputFiles({
    name: 'cover.png',
    mimeType: 'image/png',
    buffer: PNG,
  });
  await expect(page.getByRole('img', { name: 'Cover picture' })).toBeVisible();
  await page.getByLabel('Cover position across').fill('20');
  await page.getByLabel('Cover position down').fill('80');
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByRole('heading', { name: 'Framed story' })).toBeVisible();

  // The page shows the picture centred on the chosen point.
  const cover = page.getByRole('img', { name: 'Framed story cover' });
  await expect(cover).toHaveCSS('object-position', '20% 80%');

  // The edit dialog starts from the saved position; a new across value is saved.
  await page.getByRole('button', { name: 'Edit project' }).click();
  await expect(page.getByLabel('Cover position across')).toHaveValue('20');
  await page.getByLabel('Cover position across').fill('60');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(cover).toHaveCSS('object-position', '60% 80%');

  await page.reload();
  await expect(page.getByRole('img', { name: 'Framed story cover' })).toHaveCSS(
    'object-position',
    '60% 80%',
  );
});
