// Docs screenshots of the real UI over the mock bridge. Not part of `verify`
// (they'd churn); run with `just showcase`.
import { test } from '@playwright/test';
import { resolve } from 'node:path';

const out = (name: string) => resolve(import.meta.dirname, '../../docs/design/screenshots', name);
test.skip(!process.env.SHOWCASE, 'set SHOWCASE=1 (just showcase)');

const backdrop = `linear-gradient(135deg, #1d2a3a 0%, #34495e 45%, #6b7f8f 100%)`;

test('panel during a session', async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 1180 });
  await page.goto('/panel.html');
  await page.evaluate((bg) => (document.body.style.background = bg), backdrop);
  await page.getByLabel('What are you focusing on?').fill('Ship the release notes');
  await page.getByRole('button', { name: 'Start' }).click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: out('panel-session.png') });
});

test('garden', async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 1180 });
  await page.goto('/panel.html');
  await page.evaluate((bg) => (document.body.style.background = bg), backdrop);
  const tree = page.getByRole('region', { name: 'Tree' });
  await tree.getByRole('button', { name: 'Garden' }).click();
  await tree.scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  await tree.screenshot({ path: out('garden.png') });
});

test('pill', async ({ page }) => {
  await page.setViewportSize({ width: 140, height: 240 });
  await page.goto('/pill.html');
  await page.evaluate((bg) => (document.body.style.background = bg), backdrop);
  await page.waitForTimeout(600);
  await page.screenshot({ path: out('pill-goal.png') });
});

for (const name of ['sprout', 'sapling', 'recovering', 'weekend', 'diligent', 'collapsing']) {
  test(`tree: ${name}`, async ({ page }) => {
    await page.setViewportSize({ width: 440, height: 1400 });
    await page.goto(`/panel.html?tree=${name}`);
    await page.evaluate((bg) => (document.body.style.background = bg), backdrop);
    const tree = page.getByRole('region', { name: 'Tree' });
    await tree.scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    await tree.screenshot({ path: out(`tree-${name}.png`) });
  });
}
