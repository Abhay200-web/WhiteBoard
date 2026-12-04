import { expect, test, type Page } from '@playwright/test';

import { signInOwner } from './helpers';

// Files dropped on a board and things pasted onto it become cards, and cards are cut, copied and
// pasted by keyboard and menu, also onto a child board. Runs after smoke42-canvas-basics.spec.ts.

// A one-pixel PNG.
const PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWPDOwAAAABJRU5ErkJggg==';

/** Drops a file on the canvas, as a person dragging it in from the PC would. */
async function dropFile(page: Page, name: string, type: string, base64: string, x: number) {
  const data = await page.evaluateHandle(
    ([name, type, base64]) => {
      const bytes = Uint8Array.from(atob(base64!), (c) => c.charCodeAt(0));
      const transfer = new DataTransfer();
      transfer.items.add(new File([bytes], name!, { type }));
      return transfer;
    },
    [name, type, base64],
  );
  const canvas = page.getByRole('region', { name: 'Board canvas' });
  const area = (await canvas.boundingBox())!;
  const at = { clientX: area.x + x, clientY: area.y + 150 };
  await canvas.dispatchEvent('dragover', { dataTransfer: data, ...at });
  await canvas.dispatchEvent('drop', { dataTransfer: data, ...at });
}

/** Pastes text, as Ctrl+V with that on the clipboard would. */
const pasteText = (page: Page, text: string) =>
  page.evaluate((text) => {
    const data = new DataTransfer();
    data.setData('text/plain', text);
    document.body.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }),
    );
  }, text);

test('drop files, paste text, and cut, copy and paste cards', async ({ page }) => {
  await signInOwner(page);
  await page.getByRole('link', { name: 'Projects', exact: true }).click();
  await page.getByRole('link', { name: 'New project' }).click();
  await page.getByLabel('Project name').fill('Paste and drop');
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByRole('heading', { name: 'Paste and drop' })).toBeVisible();
  await page.getByRole('link', { name: 'Open board' }).click();
  await expect(page.getByLabel('Connection')).toHaveText('Live', { timeout: 15_000 });

  const items = page.locator('[data-item]');
  const canvas = page.getByRole('region', { name: 'Board canvas' });

  // A picture and a text file dropped from the PC.
  await dropFile(page, 'dot.png', 'image/png', PNG, 150);
  await expect(items.getByRole('img', { name: 'dot.png' })).toBeVisible({ timeout: 15_000 });
  await dropFile(page, 'notes.txt', 'text/plain', btoa('hello'), 600);
  await expect(items.filter({ hasText: 'notes.txt' })).toBeVisible({ timeout: 15_000 });

  // Words pasted onto the board become a note.
  await pasteText(page, 'From the clipboard');
  const note = items.filter({ hasText: 'From the clipboard' });
  await expect(note).toHaveCount(1);

  // Ctrl+C and Ctrl+V with a real clipboard.
  await page.getByText('Drag the background').click();
  await note.click();
  await page.keyboard.press('Control+c');
  await page.keyboard.press('Control+v');
  await expect(note).toHaveCount(2);
  await page.keyboard.press('Control+x');
  await expect(note).toHaveCount(1);

  // Copy from the menu, paste on a child board from its menu.
  await note.click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Copy', exact: true }).click();
  await page.getByRole('button', { name: 'Board', exact: true }).click();
  await page.getByRole('dialog').getByLabel('Board name').fill('Inside');
  await page.getByRole('dialog').getByRole('button', { name: 'Create board' }).click();
  await items.filter({ hasText: 'Inside' }).dblclick();
  await expect(page.getByLabel('Connection')).toHaveText('Live', { timeout: 15_000 });
  await expect(page.getByRole('navigation', { name: 'Board trail' })).toContainText('Inside');
  const area = (await canvas.boundingBox())!;
  await page.mouse.click(area.x + 300, area.y + 200, { button: 'right' });
  await page.getByRole('menuitem', { name: 'Paste' }).click();
  await expect(note).toHaveCount(1);
});
