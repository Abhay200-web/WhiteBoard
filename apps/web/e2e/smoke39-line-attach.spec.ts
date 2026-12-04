import { expect, test, type Locator, type Page } from '@playwright/test';

import { signInOwner } from './helpers';

// Line ends attach to cards: drag each end of an arrow onto a note, move a note and the arrow
// follows; delete it and the arrow stays. Runs after smoke38-column-stack.spec.ts.
const box = async (what: Locator) => (await what.boundingBox())!;

async function drag(page: Page, from: { x: number; y: number }, x: number, y: number) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(x, y, { steps: 10 });
  await page.mouse.up();
}

const middle = async (what: Locator) => {
  const b = await box(what);
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};

test('an arrow attached to two notes follows them', async ({ page }) => {
  await signInOwner(page);
  await page.getByRole('link', { name: 'Projects', exact: true }).click();
  await page.getByRole('link', { name: 'New project' }).click();
  await page.getByLabel('Project name').fill('Attached lines');
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByRole('heading', { name: 'Attached lines' })).toBeVisible();
  await page.getByRole('link', { name: 'Open board' }).click();
  await expect(page.getByLabel('Connection')).toHaveText('Live', { timeout: 15_000 });

  const items = page.locator('[data-item]');
  const canvas = await box(page.getByRole('region', { name: 'Board canvas' }));
  for (const [text, x] of [
    ['Start here', 60],
    ['End here', 700],
  ] as const) {
    await page.getByRole('button', { name: 'Note', exact: true }).click();
    await page.getByLabel('Note text').fill(text);
    await page.getByText('Drag the background').click();
    const b = await box(items.filter({ hasText: text }));
    await drag(page, { x: b.x + 40, y: b.y + 12 }, canvas.x + x, canvas.y + 60);
  }
  const first = items.filter({ hasText: 'Start here' });
  const second = items.filter({ hasText: 'End here' });

  // A new arrow is selected, with a handle on each end.
  await page.getByRole('button', { name: 'Arrow', exact: true }).click();
  const start = page.getByLabel('Line start');
  const end = page.getByLabel('Line end');
  for (const [handle, note] of [
    [start, first],
    [end, second],
  ] as const) {
    const to = await middle(note);
    await drag(page, await middle(handle), to.x, to.y);
  }
  // Both ends now sit just outside their notes, on the sides that face each other.
  const fromFirst = (await middle(start)).x - ((await box(first)).x + (await box(first)).width);
  expect(Math.abs(fromFirst)).toBeLessThan(10);
  expect(Math.abs((await box(second)).x - (await middle(end)).x)).toBeLessThan(10);

  // The note moves down; the arrow's end goes with it, also after a reload.
  const b = await box(second);
  await drag(page, { x: b.x + 40, y: b.y + 12 }, b.x + 40, b.y + 260);
  const line = items.filter({ has: page.locator('svg line') });
  await expect.poll(async () => (await box(line)).height).toBeGreaterThan(100);
  await page.reload();
  await expect(page.getByLabel('Connection')).toHaveText('Live', { timeout: 15_000 });
  await expect.poll(async () => (await box(line)).height).toBeGreaterThan(100);

  // Pressing the stroke selects the line.
  const on = await middle(line);
  await page.mouse.click(on.x, on.y);
  await expect(end).toBeVisible();
  const kept = await middle(end);

  // Deleting the note leaves the arrow where it was.
  await second.click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Move to trash' }).click();
  await expect(items).toHaveCount(2);
  await page.mouse.click(on.x, on.y);
  await expect.poll(async () => Math.abs((await middle(end)).y - kept.y)).toBeLessThan(2);
});
