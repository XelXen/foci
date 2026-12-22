// The panel on a frozen clock, so that timers and dates look the same every time. The
// screenshot tests and the docs pictures drive it with these.
import { expect, type Page } from '@playwright/test';

const T0 = new Date('2026-12-10T14:00:00Z');
export const frozen = { timezoneId: 'UTC', locale: 'en-US' };

/** Let time pass: at once, then a second as it really runs. */
export async function advance(page: Page, ms: number) {
  await page.clock.fastForward(ms - 1000);
  await page.clock.runFor(1000);
}

export async function load(page: Page, path: string, size = { width: 440, height: 900 }) {
  await page.clock.install({ time: T0 });
  await page.clock.pauseAt(new Date(T0.getTime() + 1000));
  await page.setViewportSize(size);
  await page.goto(path);
  await page.evaluate(() => document.fonts.ready);
}

export async function open(page: Page, query = '', size?: { width: number; height: number }) {
  await load(page, `/panel.html${query}`, size);
  await expect(page.getByText('Start a dive')).toBeVisible();
  await page.clock.runFor(1500);
}

export const panel = (page: Page) => page.locator('.panel2');
export const region = (page: Page, name: string) => page.getByRole('region', { name, exact: true });

export async function tap(page: Page, name: string | RegExp) {
  await page.getByRole('button', { name, exact: typeof name === 'string' }).click();
  await page.clock.runFor(1500);
}

export async function go(page: Page, tab: string) {
  await page.getByRole('tab', { name: tab }).click();
  await page.clock.runFor(1500);
}

export async function focusOn(page: Page, goal: string) {
  const field = page.getByLabel('What are you focusing on?');
  await field.fill(goal);
  await page.clock.runFor(500);
  await field.press('Enter');
  await page.clock.runFor(1500);
}

export async function toEnd(page: Page) {
  await page.locator('.screen').evaluate((el) => el.scrollTo(0, el.scrollHeight));
  await page.clock.runFor(500);
}

/** A message from the shell, as the pill gets it. */
export async function say(page: Page, notice: { kind: string; title: string; text: string }) {
  await page.evaluate((n) => (window as unknown as { __mock: { say: (n: unknown) => void } }).__mock.say(n), notice);
  await page.clock.runFor(1500);
}

/** Something behind the pill, which is glass. */
export const BACKDROP = 'linear-gradient(135deg, #1d2a3a 0%, #34495e 45%, #6b7f8f 100%)';
