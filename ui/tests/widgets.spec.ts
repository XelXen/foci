// Visual regression for the panel: every widget in every state, on a fixed
// clock so timers and dates are stable. New baselines are reviewed by eye
// before acceptance (AGENTS.md → Updating visual baselines).
import { expect, test, type Page } from '@playwright/test';

const T0 = new Date('2026-12-10T14:00:00Z');
// Times render in local time: pin the zone so baselines match on any machine.
test.use({ timezoneId: 'UTC', locale: 'en-US' });

/** Jump the frozen clock (timers fire once, not every tick), then settle one second. */
async function advance(page: Page, ms: number) {
  await page.clock.fastForward(ms - 1000);
  await page.clock.runFor(1000);
}

async function open(page: Page, query = '') {
  await page.clock.install({ time: T0 });
  // Frozen: time only moves through runFor, so timers render the same every run.
  await page.clock.pauseAt(new Date(T0.getTime() + 1000));
  await page.setViewportSize({ width: 440, height: 1700 });
  await page.goto(`/panel.html${query}`);
  await page.evaluate(() => document.fonts.ready);
  await expect(page.getByRole('region', { name: 'Start a session' })).toBeVisible();
  // Let the tree canvas draw its first frame.
  await page.clock.runFor(1000);
}

const shot = (page: Page, region: string, name: string) => expect(page.getByRole('region', { name: region, exact: true })).toHaveScreenshot(`widget-${name}.png`);

test('idle: every widget', async ({ page }) => {
  await open(page);
  await expect(page.locator('.ask')).toHaveScreenshot('widget-ask-empty.png');
  await shot(page, 'Start a session', 'now-idle');
  await shot(page, 'Today', 'today');
  await shot(page, 'Tree', 'tree');
  await shot(page, 'Ledger', 'ledger-empty');
  await shot(page, 'Alarms', 'alarms-empty');
  await shot(page, 'Parking lot', 'parking-empty');
});

test('session: focus, overtime, break, ended', async ({ page }) => {
  await open(page);
  await page.getByLabel('What are you focusing on?').fill('Ship the release');
  await page.getByRole('button', { name: '25 min' }).click();
  await page.getByLabel('What are you focusing on?').press('Enter');
  await advance(page, 7 * 60_000);
  await shot(page, 'Focusing on', 'now-focus');
  await advance(page, 20 * 60_000);
  await shot(page, 'Focusing on', 'now-overtime');
  await page.getByRole('button', { name: 'Take a break' }).click();
  await advance(page, 60_000);
  await shot(page, 'Break', 'now-break');
  await shot(page, 'Tree', 'tree-break');
  await page.getByRole('button', { name: 'End session' }).click();
  await shot(page, 'Ledger', 'ledger-one');
});

test('lists with items', async ({ page }) => {
  await open(page);
  const lot = page.getByRole('region', { name: 'Parking lot' });
  for (const t of ['email Sam about the invoice', 'book the dentist']) {
    await lot.getByLabel('Park a thought').fill(t);
    await lot.getByLabel('Park a thought').press('Enter');
  }
  await shot(page, 'Parking lot', 'parking-items');
  const alarms = page.getByRole('region', { name: 'Alarms' });
  await alarms.getByLabel('Alarm label').fill('Stand up');
  await alarms.getByLabel('Minutes from now').fill('30');
  await alarms.getByRole('button', { name: 'Add' }).click();
  await shot(page, 'Alarms', 'alarms-one');
});

test('ask: a quick command and its reply', async ({ page }) => {
  await open(page);
  const ask = page.getByRole('textbox', { name: 'Ask foci' });
  await ask.fill('remind me in 10 min to stretch');
  await ask.press('Enter');
  await expect(page.getByRole('status')).toContainText('Alarm in 10 min');
  await expect(page.locator('.ask')).toHaveScreenshot('widget-ask-replied.png');
});

test('garden and settings', async ({ page }) => {
  await open(page);
  await page.getByRole('region', { name: 'Tree' }).getByRole('button', { name: 'Garden' }).click();
  await shot(page, 'Tree', 'garden');
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.locator('.panel')).toHaveScreenshot('panel-settings.png');
});

// (collapsing is not here: in the app a dead tree is buried and replanted.)
for (const t of ['sprout', 'sapling', 'recovering', 'weekend']) {
  test(`tree: ${t}`, async ({ page }) => {
    await open(page, `?tree=${t}`);
    await shot(page, 'Tree', `tree-${t}`);
  });
}
