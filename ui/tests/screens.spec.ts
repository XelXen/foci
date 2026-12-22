// Visual regression: every screen and its key states, on a frozen clock so timers
// and dates are stable. Reduced motion (config) renders the tank as a still frame.
// New baselines are reviewed by eye before acceptance (AGENTS.md).
import { expect, test } from '@playwright/test';
import { BACKDROP, advance, focusOn, frozen, go, load, open, panel, region, say, tap, toEnd } from './frozen';

test.use(frozen);

test('home: idle, quests, and a goal as foci reads it', async ({ page }) => {
  await open(page);
  await expect(panel(page)).toHaveScreenshot('panel-home.png');
  await expect(region(page, 'Daily quests')).toHaveScreenshot('home-quests.png');
  await page.getByLabel('What are you focusing on?').fill('Write the biology essay');
  await page.getByLabel('Your own length in minutes').fill('35');
  await page.clock.runFor(500);
  await expect(region(page, 'Focus')).toHaveScreenshot('home-goal.png');
});

test('home: focus, overtime, break, the dive, egg, reveal', async ({ page }) => {
  await open(page);
  await tap(page, /^25/);
  await focusOn(page, 'Ship the release');
  await advance(page, 7 * 60_000);
  await expect(panel(page)).toHaveScreenshot('home-focus.png');
  await advance(page, 20 * 60_000);
  await expect(region(page, 'Focus')).toHaveScreenshot('home-overtime.png');
  await tap(page, 'Break');
  await advance(page, 60_000);
  await expect(region(page, 'Focus')).toHaveScreenshot('home-break.png');
  await tap(page, 'Back to work');
  await tap(page, 'End');
  await expect(page.getByRole('dialog', { name: 'Session complete' })).toBeVisible();
  await expect(panel(page)).toHaveScreenshot('reflect.png');
  // From here nothing shows a clock: let real time drive the transitions.
  await page.clock.resume();
  await page.getByRole('button', { name: 'Skip' }).click();
  await page.waitForTimeout(800);
  await expect(region(page, 'An egg is ready')).toHaveScreenshot('home-egg.png');
  await page.getByRole('button', { name: 'Hatch', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Release into the Deep' })).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(panel(page)).toHaveScreenshot('reveal.png');
});

test('what foci sees: beside the goal, neither, against it, after a tap, back from being away', async ({ page }) => {
  for (const [query, shot] of [['?sees=beside', 'sees-beside.png'], ['?sees=music', 'sees-waits.png'], ['?sees=lure', 'sees-lure.png'], ['?away=24', 'sees-away.png']] as const) {
    await open(page, query);
    await focusOn(page, 'Write the biology essay');
    await expect(region(page, 'What foci sees')).toHaveScreenshot(shot);
    if (query !== '?sees=lure') continue;
    await tap(page, "It's work");
    await expect(region(page, 'What foci sees')).toHaveScreenshot('sees-said.png');
  }
});

test('deep: tank, guide, decor, awards, a creature', async ({ page }) => {
  await open(page);
  await go(page, 'Deep');
  await expect(panel(page)).toHaveScreenshot('panel-deep.png');
  await tap(page, 'Decor');
  await expect(panel(page)).toHaveScreenshot('deep-decor.png');
  await tap(page, 'Awards');
  await expect(panel(page)).toHaveScreenshot('deep-awards.png');
  await tap(page, 'Field guide');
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

test('plan', async ({ page }) => {
  await open(page);
  await go(page, 'Plan');
  await expect(panel(page)).toHaveScreenshot('panel-plan.png');
  const ask = page.getByRole('textbox', { name: 'Ask foci' });
  await ask.fill('remind me in 10 min to stretch');
  await ask.press('Enter');
  await expect(page.getByRole('status')).toContainText('Reminder in 10 min');
  await expect(page.locator('.ask')).toHaveScreenshot('widget-ask-replied.png');
});

test('stats: the charts, the log and a dive from it', async ({ page }) => {
  await open(page);
  await go(page, 'Stats');
  await expect(panel(page)).toHaveScreenshot('panel-stats.png');
  await toEnd(page);
  await expect(panel(page)).toHaveScreenshot('stats-rest.png');
  await tap(page, /Write the release notes/);
  await expect(panel(page)).toHaveScreenshot('stats-dive.png');
  await open(page, '?deep=new');
  await go(page, 'Stats');
  await expect(panel(page)).toHaveScreenshot('stats-new.png');
});

test('settings', async ({ page }) => {
  await open(page);
  await tap(page, 'Settings');
  await expect(panel(page)).toHaveScreenshot('panel-settings.png');
  await tap(page, 'Custom');
  await toEnd(page);
  await expect(panel(page)).toHaveScreenshot('settings-rest.png');
});

test('the pill says things, and counts down to a reminder', async ({ page }) => {
  await load(page, '/pill.html', { width: 300, height: 240 });
  await page.evaluate((bg) => (document.documentElement.style.background = bg), BACKDROP);
  for (const notice of [
    { kind: 'blockEnded', title: 'Block done', text: 'Time for a break?' },
    { kind: 'backOnBreak', title: 'Break, 4 min left', text: 'It began when you left.' },
    { kind: 'reminder', title: 'Reminder', text: 'Call the bank about the card that was charged twice last week' },
  ]) {
    await say(page, notice);
    await expect(page).toHaveScreenshot(`pill-${notice.kind}.png`);
  }
  await page.evaluate(() => {
    const { api } = (window as unknown as { __mock: { api: { endSession(): Promise<unknown>; addAlarm(label: string, at: number | null, inMinutes: number): Promise<unknown> } } }).__mock;
    return api.endSession().then(() => api.addAlarm('Call Sam', null, 25));
  });
  await page.clock.runFor(11_000); // the message has gone
  await expect(page).toHaveScreenshot('pill-soon.png');
});

test('the tour: a goal and its windows, and the first dive', async ({ page }) => {
  await load(page, '/panel.html?firstrun', { width: 440, height: 740 });
  await page.clock.runFor(1500);
  await tap(page, /I'm new/);
  await tap(page, 'Next');
  await expect(panel(page)).toHaveScreenshot('tour-decide.png');
  for (let i = 0; i < 4; i++) await tap(page, 'Next');
  await tap(page, 'Got it');
  await expect(panel(page)).toHaveScreenshot('tour-start.png');
});
