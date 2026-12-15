// Docs screenshots of the real UI over the mock bridge. Not part of `verify`
// (they'd churn); run with `just showcase`.
import { test } from '@playwright/test';
import { resolve } from 'node:path';

const out = (name: string) => resolve(import.meta.dirname, '../../docs/design/screenshots', name);
test.skip(!process.env.SHOWCASE, 'set SHOWCASE=1 (just showcase)');

const backdrop = `linear-gradient(135deg, #1d2a3a 0%, #34495e 45%, #6b7f8f 100%)`;

async function panelAt(page: import('@playwright/test').Page, query = '') {
  await page.setViewportSize({ width: 440, height: 900 });
  await page.goto(`/panel.html${query}`);
  await page.evaluate((bg) => (document.body.style.background = bg), backdrop);
}

test('panel: home', async ({ page }) => {
  await panelAt(page);
  await page.waitForTimeout(600);
  await page.screenshot({ path: out('panel-home.png') });
});

test('panel during a session', async ({ page }) => {
  await panelAt(page);
  await page.getByLabel('What are you focusing on?').fill('Ship the release notes');
  await page.getByRole('button', { name: 'Start focus' }).click();
  await page.waitForTimeout(600);
  await page.screenshot({ path: out('panel-session.png') });
});

for (const deep of ['mid', 'abyss']) {
  test(`the deep: ${deep}`, async ({ page }) => {
    await panelAt(page, `?deep=${deep}`);
    await page.getByRole('tab', { name: 'Deep' }).click();
    await page.waitForTimeout(800);
    await page.screenshot({ path: out(`deep-${deep}.png`) });
  });
}

test('life in the deep', async ({ page }) => {
  await panelAt(page);
  await page.getByRole('tab', { name: 'Deep' }).click();
  await page.waitForTimeout(800);
  await page.getByRole('region', { name: 'Families' }).screenshot({ path: out('life.png') });
  await page.getByRole('region', { name: 'Chronicle' }).screenshot({ path: out('chronicle.png') });
});

test('hatch', async ({ page }) => {
  await panelAt(page, '?hatch=1');
  await page.getByRole('button', { name: 'Hatch', exact: true }).click();
  await page.getByRole('button', { name: 'Release into the Deep' }).waitFor();
  await page.waitForTimeout(800);
  await page.screenshot({ path: out('hatch.png') });
});

test('stats', async ({ page }) => {
  await panelAt(page);
  await page.getByRole('tab', { name: 'Stats' }).click();
  await page.waitForTimeout(800);
  await page.screenshot({ path: out('stats.png') });
});

test('pill', async ({ page }) => {
  await page.setViewportSize({ width: 140, height: 240 });
  await page.goto('/pill.html');
  await page.evaluate((bg) => (document.body.style.background = bg), backdrop);
  await page.waitForTimeout(600);
  await page.screenshot({ path: out('pill-goal.png') });
});

test('glow key', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 700 });
  await page.goto('/gallery.html?key');
  await page.waitForTimeout(600);
  await page.locator('main[data-key]').screenshot({ path: out('glow-key.png') });
});

test('first run', async ({ page }) => {
  await panelAt(page, '?firstrun');
  await page.waitForTimeout(1200);
  await page.screenshot({ path: out('onboarding.png') });
});
