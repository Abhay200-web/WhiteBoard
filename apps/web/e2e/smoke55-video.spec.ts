import { expect, test } from '@playwright/test';

import { signInOwner, openProjects } from './helpers';

// A pasted YouTube link becomes a video card: nothing is loaded from the video site until Play is
// pressed, then the no-cookie player opens in the card. The card is still a video after a reload.
// Runs after smoke54-column-collapse.spec.ts.
test('a pasted YouTube link plays in its card', async ({ page }) => {
  await signInOwner(page);
  // The test does not depend on the internet: the player's requests are answered here.
  const played: string[] = [];
  await page.route('https://www.youtube-nocookie.com/**', (route) => {
    played.push(route.request().url());
    return route.fulfill({ contentType: 'text/html', body: '<p>player</p>' });
  });
  await openProjects(page);
  await page.getByRole('link', { name: 'New project' }).click();
  await page.getByLabel('Project name').fill('Video card');
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByRole('heading', { name: 'Video card' })).toBeVisible();
  await page.getByRole('link', { name: 'Open board' }).click();
  await expect(page.getByLabel('Connection')).toHaveText('Live', { timeout: 15_000 });

  await page.evaluate((text) => {
    const data = new DataTransfer();
    data.setData('text/plain', text);
    document.body.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }),
    );
  }, 'https://youtu.be/dQw4w9WgXcQ');

  const play = page.locator('[data-item]').getByRole('button', { name: /^Play / });
  await expect(play).toBeVisible({ timeout: 15_000 });
  expect(played).toHaveLength(0);

  await play.click();
  const player = page.locator('[data-item] iframe');
  await expect(player).toHaveAttribute(
    'src',
    'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1',
  );
  await expect.poll(() => played.length).toBeGreaterThan(0);

  await page.reload();
  await expect(page.locator('[data-item]').getByRole('button', { name: /^Play / })).toBeVisible({
    timeout: 15_000,
  });
});
