import { expect, test, type Locator, type Page } from '@playwright/test';

import { signInOwner, openProjects } from './helpers';

// Columns stack the cards dropped in them: the cards line up, move with the column, leave when
// dragged out and are deleted with it. A tool dropped on a column makes its card there.
// Runs after smoke37-rich-notes.spec.ts.
const box = async (what: Locator) => (await what.boundingBox())!;

/** Drags an element, held near its top-left corner, so that corner area ends up at a page point. */
async function drag(page: Page, what: Locator, x: number, y: number) {
  const from = await box(what);
  await page.mouse.move(from.x + 40, from.y + 12);
  await page.mouse.down();
  await page.mouse.move(x, y, { steps: 10 });
  await page.mouse.up();
}

test('cards dropped in a column stack, move with it and leave again', async ({ page }) => {
  await signInOwner(page);
  await openProjects(page);
  await page.getByRole('link', { name: 'New project' }).click();
  await page.getByLabel('Project name').fill('Column stacks');
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByRole('heading', { name: 'Column stacks' })).toBeVisible();
  await page.getByRole('link', { name: 'Open board' }).click();
  await expect(page.getByLabel('Connection')).toHaveText('Live', { timeout: 15_000 });

  const items = page.locator('[data-item]');
  const canvas = await box(page.getByRole('region', { name: 'Board canvas' }));
  const done = () => page.getByLabel('Connection').click();

  await page.getByRole('button', { name: 'Column', exact: true }).click();
  await page.getByLabel('Column title').fill('Stack');
  await done();
  const column = items.filter({ hasText: 'Stack' });
  await drag(page, column, canvas.x + 500, canvas.y + 40);
  await expect(column).toContainText('0 cards');

  for (const text of ['First', 'Second']) {
    await page.getByRole('button', { name: 'Note', exact: true }).click();
    await page.getByLabel('Note text').fill(text);
    await done();
    const note = items.filter({ hasText: text });
    const target = await box(column);
    // The second note goes low in the column, under the first.
    await drag(page, note, target.x + 40, target.y + target.height - 80);
  }
  const first = items.filter({ hasText: 'First' });
  const second = items.filter({ hasText: 'Second' });
  await expect(column).toContainText('2 cards');
  const inside = await box(column);
  expect((await box(first)).width).toBeLessThan(inside.width);
  expect((await box(first)).x).toBeGreaterThan(inside.x);
  expect((await box(second)).y).toBeGreaterThan(
    (await box(first)).y + (await box(first)).height - 1,
  );

  // Dragging the second above the first swaps them.
  await drag(page, second, inside.x + 48, inside.y + 70);
  await expect.poll(async () => (await box(second)).y < (await box(first)).y).toBe(true);

  // The column takes its cards along, and the stack is kept.
  const before = (await box(first)).x - (await box(column)).x;
  await drag(page, column, canvas.x + 360, canvas.y + 40);
  await expect.poll(async () => (await box(first)).x - (await box(column)).x).toBe(before);
  await page.reload();
  await expect(page.getByLabel('Connection')).toHaveText('Live', { timeout: 15_000 });
  await expect(column).toContainText('2 cards');

  // Out of the column again.
  await drag(page, first, canvas.x + 80, canvas.y + 300);
  await expect(column).toContainText('1 card');

  // Deleting the column deletes what is stacked in it; one undo brings both back.
  const at = await box(column);
  await page.mouse.click(at.x + 20, at.y + 10, { button: 'right' });
  await page.getByRole('menuitem', { name: 'Move to trash' }).click();
  await expect(items).toHaveCount(1);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(items).toHaveCount(3);
});

test('a tool dropped on a column makes its card inside it', async ({ page }) => {
  await signInOwner(page);
  await openProjects(page);
  await page.getByRole('link', { name: 'New project' }).click();
  await page.getByLabel('Project name').fill('Tool drops');
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByRole('heading', { name: 'Tool drops' })).toBeVisible();
  await page.getByRole('link', { name: 'Open board' }).click();
  await expect(page.getByLabel('Connection')).toHaveText('Live', { timeout: 15_000 });

  const items = page.locator('[data-item]');
  const region = page.getByRole('region', { name: 'Board canvas' });
  const canvas = await box(region);
  const done = () => page.getByLabel('Connection').click();

  await page.getByRole('button', { name: 'Column', exact: true }).click();
  await page.getByLabel('Column title').fill('Inbox');
  await done();
  const column = items.filter({ hasText: 'Inbox' });
  await drag(page, column, canvas.x + 500, canvas.y + 40);
  const at = await box(column);
  const intoColumn = {
    targetPosition: { x: at.x - canvas.x + at.width / 2, y: at.y - canvas.y + 90 },
  };

  // A note dropped there is written in the column.
  await page.getByRole('button', { name: 'Note', exact: true }).dragTo(region, intoColumn);
  await expect(page.getByRole('textbox', { name: 'Note text' })).toBeFocused();
  await page.keyboard.type('Dropped');
  await page.keyboard.press('Escape');
  await expect(column).toContainText('1 card');
  const note = await box(items.filter({ hasText: 'Dropped' }));
  expect(note.x).toBeGreaterThan(at.x);
  expect(note.width).toBeLessThan(at.width);

  // A comment card dropped there joins it too, and one undo takes it away again.
  await page.getByRole('button', { name: 'Comment', exact: true }).dragTo(region, intoColumn);
  await expect(column).toContainText('2 cards');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(column).toContainText('1 card');
  await expect(items).toHaveCount(2);
});
