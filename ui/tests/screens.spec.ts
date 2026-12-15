// Visual regression for the panel (foci 2): every screen and its key states,
// on a frozen clock so timers and dates are stable. Reduced motion (config)
// renders the tank as a still frame. New baselines are reviewed by eye before
// acceptance (AGENTS.md → Updating visual baselines).
import { expect, test, type Page } from '@playwright/test';

const T0 = new Date('2026-12-10T14:00:00Z');
test.use({ timezoneId: 'UTC', locale: 'en-US' });

async function advance(page: Page, ms: number) {
  await page.clock.fastForward(ms - 1000);
  await page.clock.runFor(1000);
}

async function open(page: Page, query = '') {
  await page.clock.install({ time: T0 });
  await page.clock.pauseAt(new Date(T0.getTime() + 1000));
  await page.setViewportSize({ width: 440, height: 900 });
  await page.goto(`/panel.html${query}`);
  await page.evaluate(() => document.fonts.ready);
  await expect(page.getByText('Start a dive')).toBeVisible();
  await page.clock.runFor(1500);
}

const panel = (page: Page) => page.locator('.panel2');
const region = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const go = async (page: Page, tab: string) => {
  await page.getByRole('tab', { name: tab }).click();
  await page.clock.runFor(1500);
};

test('home: idle, quests, today', async ({ page }) => {
  await open(page);
  await expect(panel(page)).toHaveScreenshot('panel-home.png');
  await expect(region(page, 'Daily quests')).toHaveScreenshot('home-quests.png');
});

test('home: focus, overtime, break, reflect, egg, reveal', async ({ page }) => {
  await open(page);
  await page.getByLabel('What are you focusing on?').fill('Ship the release');
  await page.getByRole('button', { name: /^25/ }).click();
  await page.getByLabel('What are you focusing on?').press('Enter');
  await advance(page, 7 * 60_000);
  await expect(panel(page)).toHaveScreenshot('home-focus.png');
  await advance(page, 20 * 60_000);
  await expect(region(page, 'Focus')).toHaveScreenshot('home-overtime.png');
  await page.getByRole('button', { name: 'Break' }).click();
  await advance(page, 60_000);
  await expect(region(page, 'Focus')).toHaveScreenshot('home-break.png');
  // From here nothing shows a clock: let real time drive the transitions.
  await page.clock.resume();
  await page.getByRole('button', { name: 'Back to work' }).click();
  await page.getByRole('button', { name: 'End' }).click();
  await expect(page.getByRole('dialog', { name: 'Session complete' })).toBeVisible();
  await page.waitForTimeout(800);
  await expect(panel(page)).toHaveScreenshot('reflect.png');
  await page.getByRole('button', { name: 'Skip' }).click();
  await expect(page.getByText('Tap to hatch')).toBeVisible();
  await page.waitForTimeout(800);
  await expect(region(page, 'Focus')).toHaveScreenshot('home-egg.png');
  await page.getByRole('button', { name: 'Hatch', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Release into the Deep' })).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(panel(page)).toHaveScreenshot('reveal.png');
});

test('deep: tank, guide, decor, awards, a creature', async ({ page }) => {
  await open(page);
  await go(page, 'Deep');
  await expect(panel(page)).toHaveScreenshot('panel-deep.png');
  await page.getByRole('button', { name: 'Decor' }).click();
  await page.clock.runFor(1000);
  await expect(panel(page)).toHaveScreenshot('deep-decor.png');
  await page.getByRole('button', { name: 'Awards' }).click();
  await page.clock.runFor(1000);
  await expect(panel(page)).toHaveScreenshot('deep-awards.png');
  await page.getByRole('button', { name: 'Field guide' }).click();
  await page.locator('.guide__tile[data-found="true"]').first().click();
  await page.clock.runFor(1500);
  await expect(panel(page)).toHaveScreenshot('deep-species.png');
});

test('deep: families and the chronicle', async ({ page }) => {
  await open(page);
  await go(page, 'Deep');
  await expect(page.getByRole('button', { name: 'Life' })).toHaveAttribute('aria-pressed', 'true');
  await expect(region(page, 'Families')).toHaveScreenshot('deep-families.png');
  await expect(region(page, 'Chronicle')).toHaveScreenshot('deep-chronicle.png');
});

test('deep: the abyss and a brand-new tank', async ({ page }) => {
  await open(page, '?deep=abyss');
  await go(page, 'Deep');
  await expect(page.locator('.tankwrap')).toHaveScreenshot('tank-abyss.png');
  await open(page, '?deep=new');
  await go(page, 'Deep');
  await expect(page.locator('.tankwrap')).toHaveScreenshot('tank-new.png');
});

test('plan and stats', async ({ page }) => {
  await open(page);
  await go(page, 'Plan');
  await expect(panel(page)).toHaveScreenshot('panel-plan.png');
  const ask = page.getByRole('textbox', { name: 'Ask foci' });
  await ask.fill('remind me in 10 min to stretch');
  await ask.press('Enter');
  await expect(page.getByRole('status')).toContainText('Alarm in 10 min');
  await expect(page.locator('.ask')).toHaveScreenshot('widget-ask-replied.png');
  await go(page, 'Stats');
  await expect(panel(page)).toHaveScreenshot('panel-stats.png');
});

test('settings', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.clock.runFor(1000);
  await expect(panel(page)).toHaveScreenshot('panel-settings.png');
});
