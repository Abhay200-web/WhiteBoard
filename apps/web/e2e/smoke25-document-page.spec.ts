import { expect, test } from '@playwright/test';

import { signInOwner } from './helpers';

// Phase C step 6, phase 2 (document card): a document opens on its own page, its text is kept
// across a reload, the toolbar adds a link, an emoji and a mention, and the document downloads as
// Markdown and Word. Runs after smoke24-templates-more.spec.ts.
test.describe.configure({ mode: 'serial' });

test('a document opens on its own page, keeps its text, and downloads', async ({ page }) => {
  test.setTimeout(180_000);
  await signInOwner(page);
  await page.getByRole('link', { name: 'Projects', exact: true }).click();
  await page.getByRole('link', { name: 'New project' }).click();
  await page.getByLabel('Project name').fill('Page story');
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByRole('heading', { name: 'Page story' })).toBeVisible();
  await page.getByRole('link', { name: 'Open board' }).click();
  await expect(page.getByLabel('Connection')).toHaveText('Live', { timeout: 15_000 });

  // A document in its dialog, with a title and a line of text.
  await page.getByRole('button', { name: 'Document', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Title').fill('Spring plan');
  await dialog.getByRole('textbox', { name: 'Document text' }).click();
  await page.keyboard.type('Ideas for the launch');

  // The toolbar: a link added to the text, an emoji, and a mention of the owner.
  await dialog.getByRole('button', { name: 'Link', exact: true }).click();
  await dialog.getByRole('textbox', { name: 'Link address' }).fill('https://example.com/spring');
  await dialog.getByRole('button', { name: 'Add link' }).click();
  await dialog.getByRole('button', { name: 'Insert ✅' }).click();
  await dialog.getByRole('button', { name: '@ Mention' }).click();
  await page.getByRole('list', { name: 'Mention someone' }).getByRole('button').first().click();
  await expect(dialog.getByRole('textbox', { name: 'Document text' })).toContainText('✅');
  await expect(dialog.getByRole('textbox', { name: 'Document text' }).locator('a')).toHaveAttribute(
    'href',
    'https://example.com/spring',
  );

  // Open it as its own page: the same document, with the text kept.
  await dialog.getByRole('link', { name: 'Open as a page' }).click();
  await expect(page).toHaveURL(/\/e\/[^/]+\/[^/]+$/);
  const text = page.getByRole('textbox', { name: 'Document text' });
  await expect(text).toContainText('Ideas for the launch');

  // A change on the page is kept across a reload.
  await text.click();
  await page.keyboard.press('End');
  await page.keyboard.type(' and more');
  await expect(text).toContainText('and more');
  await page.reload();
  await expect(page.getByRole('textbox', { name: 'Document text' })).toContainText('and more', {
    timeout: 15_000,
  });
  await expect(page.getByRole('textbox', { name: 'Title' })).toHaveValue('Spring plan');

  // The Word and Markdown downloads both come from the Host.
  const markdown = page.waitForResponse(
    (r) => r.url().includes('/export?format=markdown') && r.status() === 200,
  );
  await page.getByRole('button', { name: 'Download Markdown' }).click();
  await markdown;
  const word = page.waitForResponse(
    (r) => r.url().includes('/export?format=docx') && r.status() === 200,
  );
  await page.getByRole('button', { name: 'Download Word' }).click();
  await word;
});
