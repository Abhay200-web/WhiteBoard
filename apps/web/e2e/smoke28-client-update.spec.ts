import { expect, test } from '@playwright/test';

import { signInOwner } from './helpers';

// Phase C step C4.3, client updates, through the real UI: the owner publishes the installer of a
// release on Settings > Host and the Host reports it. The installer here is a stand-in: only its
// Windows Installer signature is real, which is all the Host checks. Runs after
// smoke27-cover-position.spec.ts.
test.describe.configure({ mode: 'serial' });

// An OLE compound file signature (the start of every .msi) and some bytes after it.
const MSI = Buffer.concat([
  Buffer.from('d0cf11e0a1b11ae1', 'hex'),
  Buffer.from('stand-in installer'),
]);

test('the owner publishes the client installer on Settings > Host', async ({ page }) => {
  test.setTimeout(120_000);
  await signInOwner(page);
  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  await page.getByRole('link', { name: 'Host' }).click();

  await expect(page.getByText('No installer is published.')).toBeVisible();
  await page.getByLabel(/Release version/).fill('0.1.0');
  await page.getByLabel('Installer (.msi)').setInputFiles({
    name: 'Whiteboard_0.1.0_x64_en-US.msi',
    mimeType: 'application/x-msi',
    buffer: MSI,
  });
  await page.getByRole('button', { name: 'Publish installer' }).click();
  await expect(page.getByText(/Published: version/)).toContainText('version 0.1.0');

  // The Host offers the same release to the desktop apps, without signing in.
  const offer = await page.request.get(`${new URL(page.url()).origin}/host/update`);
  expect(offer.status()).toBe(200);
  expect(await offer.json()).toMatchObject({ version: '0.1.0', fileName: 'Whiteboard-0.1.0.msi' });
});
