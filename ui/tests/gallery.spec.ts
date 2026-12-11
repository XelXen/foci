import { expect, test } from '@playwright/test';

// Visual regression: every gallery cell is a baseline. New baselines are
// reviewed by eye before acceptance (AGENTS.md → Updating visual baselines).
test('gallery: every cell matches its baseline', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 2000 });
  await page.goto('http://localhost:4173/gallery.html');
  await page.evaluate(() => document.fonts.ready);
  const cells = page.locator('[data-cell]');
  await expect(cells.first()).toBeVisible();
  const ids = await cells.evaluateAll((els) => els.map((e) => e.getAttribute('data-cell') ?? ''));
  expect(ids.length).toBe(21);
  for (const id of ids) {
    await expect(page.locator(`[data-cell="${id}"] > div`)).toHaveScreenshot(`${id}.png`);
  }
});

test('gallery overview', async ({ page }) => {
  await page.setViewportSize({ width: 1260, height: 1880 });
  await page.goto('http://localhost:4173/gallery.html');
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: '../docs/design/screenshots/gallery-glow.png', fullPage: true });
});
