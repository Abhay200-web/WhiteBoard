import { expect, test } from '@playwright/test';

import { signInOwner } from './helpers';

// Presenting a board: the tools disappear, comments can be hidden, editing can be prevented, and
// Esc returns to normal. Runs after smoke32-shortcuts.spec.ts.
test('present a board: hide comments, prevent editing, stop with Esc', async ({ page }) => {
  await signInOwner(page);
  await page.getByRole('link', { name: 'Projects', exact: true }).click();
  await page.getByRole('link', { name: 'New project' }).click();
  await page.getByLabel('Project name').fill('Presentation');
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByRole('heading', { name: 'Presentation' })).toBeVisible();
  await page.getByRole('link', { name: 'Open board' }).click();
  await expect(page.getByLabel('Connection')).toHaveText('Live', { timeout: 15_000 });

  await page.getByRole('button', { name: 'Comment', exact: true }).click();
  await page.getByRole('button', { name: 'To-do', exact: true }).click();
  await page.keyboard.type('Show it');
  await page.keyboard.press('Escape');
  const cards = page.locator('[data-item]');
  await expect(cards).toHaveCount(2);
  const tools = page.getByRole('toolbar', { name: 'Add to board' });
  const bar = page.getByRole('toolbar', { name: 'Presentation' });

  await page.getByRole('button', { name: 'Present', exact: true }).click();
  await expect(bar).toBeVisible();
  await expect(tools).toBeHidden();

  await bar.getByLabel('Hide comments').check();
  await expect(cards).toHaveCount(1);

  // With editing prevented, a press on the tick box changes nothing and Delete removes nothing.
  await bar.getByLabel('Prevent editing').check();
  const tick = page.getByRole('checkbox', { name: 'Show it', includeHidden: true });
  const box = (await tick.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(tick).toHaveAttribute('aria-checked', 'false');
  await page.keyboard.press('Delete');
  await expect(cards).toHaveCount(1);

  // Esc works also while one of the options has the focus.
  await bar.getByLabel('Prevent editing').focus();
  await page.keyboard.press('Escape');
  await expect(bar).toHaveCount(0);
  await expect(tools).toBeVisible();
  await expect(cards).toHaveCount(2);

  await page.keyboard.press('Control+Alt+p');
  await expect(bar).toBeVisible();
  await bar.getByRole('button', { name: 'Stop presenting' }).click();
  await expect(tools).toBeVisible();
});
