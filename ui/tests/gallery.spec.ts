import { expect, test } from '@playwright/test';

// Every gallery cell has a reference picture. Look at each new one before you keep it.
test('gallery: every cell matches its baseline', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 2000 });
  await page.goto('/gallery.html');
  await page.evaluate(() => document.fonts.ready);
  const cells = page.locator('[data-cell]');
  await expect(cells.first()).toBeVisible();
  const ids = await cells.evaluateAll((els) => els.map((e) => e.getAttribute('data-cell') ?? ''));
  expect(ids.length).toBe(21);
  for (const id of ids) {
    await expect(page.locator(`[data-cell="${id}"] > div`)).toHaveScreenshot(`${id}.png`);
  }
});
