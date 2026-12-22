// The pictures in the README and the user guide: the app's own interface over the mock
// bridge. Not part of `verify`; make them anew with `just showcase`.
import { test, type Locator } from '@playwright/test';
import { resolve } from 'node:path';
import { BACKDROP, advance, focusOn, frozen, go, load, open, panel, region, say, tap } from './frozen';

test.skip(!process.env.SHOWCASE, 'set SHOWCASE=1 (just showcase)');
test.use(frozen);

const file = (name: string) => ({ path: resolve(import.meta.dirname, '../../docs/images', `${name}.png`) });
/** Springs run on the browser's own clock, not the frozen one: they are taken to their end. */
const shot = (what: Locator, name: string) => what.screenshot({ ...file(name), animations: 'disabled' });

test('a session, from the goal to the dive', async ({ page }) => {
  await open(page);
  await shot(panel(page), 'home');
  await page.getByLabel('What are you focusing on?').fill('Write the biology essay');
  await page.clock.runFor(500);
  await page.getByLabel('What are you focusing on?').blur();
  await shot(region(page, 'Focus'), 'goal');
  await open(page, '?sees=fits');
  await focusOn(page, 'Write the release notes');
  await page.getByLabel('Park a thought').blur();
  await advance(page, 19 * 60_000);
  await shot(panel(page), 'home-focus');
  await advance(page, 33 * 60_000);
  await tap(page, 'End');
  await shot(panel(page), 'dive');
});

test('what foci sees', async ({ page }) => {
  await open(page, '?sees=lure');
  await focusOn(page, 'Write the biology essay');
  await shot(region(page, 'What foci sees'), 'sees');
});

test('the Deep', async ({ page }) => {
  await open(page);
  await go(page, 'Deep');
  await shot(panel(page), 'deep-tab');
  await shot(region(page, 'Families'), 'life');
  await shot(region(page, 'Chronicle'), 'chronicle');
  await open(page, '?deep=abyss');
  await go(page, 'Deep');
  await shot(panel(page), 'deep');
});

test('hatching', async ({ page }) => {
  await open(page, '?hatch=1');
  await tap(page, 'Hatch');
  await page.getByRole('button', { name: 'Release into the Deep' }).waitFor();
  await page.clock.runFor(1500);
  await shot(panel(page), 'hatch');
});

test('plan, stats and settings', async ({ page }) => {
  await open(page);
  await go(page, 'Plan');
  await shot(panel(page), 'plan');
  await go(page, 'Stats');
  await shot(panel(page), 'stats');
  await tap(page, 'Settings');
  await shot(panel(page), 'settings');
});

test('first run', async ({ page }) => {
  await load(page, '/panel.html?firstrun', { width: 440, height: 740 });
  await page.clock.runFor(1500);
  await shot(panel(page), 'onboarding');
  await tap(page, /I'm new/);
  await tap(page, 'Next');
  await shot(panel(page), 'decide');
});

test('the pill', async ({ page }) => {
  await load(page, '/pill.html', { width: 300, height: 240 });
  await page.evaluate((bg) => (document.documentElement.style.background = bg), BACKDROP);
  await page.clock.runFor(1500);
  await page.screenshot({ ...file('pill'), animations: 'disabled', clip: { x: 160, y: 0, width: 140, height: 240 } });
  await say(page, { kind: 'blockEnded', title: 'Block done', text: 'Time for a break?' });
  await shot(page.locator('html'), 'pill-message');
});

test('how to read the glow', async ({ page }) => {
  await load(page, '/gallery.html?key', { width: 800, height: 700 });
  await page.clock.runFor(1500);
  await shot(page.locator('main[data-key]'), 'glow-key');
});
