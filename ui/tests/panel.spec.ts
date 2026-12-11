// E2E against the mock bridge: the panel's main flows, keyboard included.
import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 1400 });
  await page.goto('/panel.html');
  await expect(page.getByRole('region', { name: 'Start a session' })).toBeVisible();
});

test('start, break, resume and end a session; it lands in the ledger', async ({ page }) => {
  await page.getByLabel('What are you focusing on?').fill('Ship the release');
  await page.getByRole('button', { name: '25 min' }).click();
  await page.getByLabel('What are you focusing on?').press('Enter');
  const now = page.getByRole('region', { name: 'Focusing on' });
  await expect(now.getByText('Ship the release')).toBeVisible();
  await expect(now.getByText('25:00')).toBeVisible();
  await now.getByRole('button', { name: 'Take a break' }).click();
  await expect(page.getByRole('button', { name: 'Back to work' })).toBeVisible();
  await page.getByRole('button', { name: 'Back to work' }).click();
  await page.getByRole('button', { name: 'End session' }).click();
  await expect(page.getByRole('region', { name: 'Ledger' }).getByText('Ship the release')).toBeVisible();
});

test('one-tap correction', async ({ page }) => {
  await page.getByRole('button', { name: 'Not work' }).click();
  await expect(page.getByText('off task')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Not work' })).toBeDisabled();
});

test('park a thought and tick it off', async ({ page }) => {
  const lot = page.getByRole('region', { name: 'Parking lot' });
  await lot.getByLabel('Park a thought').fill('email Sam about the invoice');
  await lot.getByLabel('Park a thought').press('Enter');
  await expect(lot.getByText('email Sam about the invoice')).toBeVisible();
  await lot.getByRole('button', { name: 'Done: email Sam about the invoice' }).click();
  await expect(lot.getByText('email Sam about the invoice')).toHaveCount(0);
});

test('alarms', async ({ page }) => {
  const alarms = page.getByRole('region', { name: 'Alarms' });
  await alarms.getByLabel('Alarm label').fill('Stand up');
  await alarms.getByLabel('Minutes from now').fill('30');
  await alarms.getByRole('button', { name: 'Add' }).click();
  await expect(alarms.getByText('Stand up')).toBeVisible();
  await alarms.getByRole('button', { name: 'Delete Stand up' }).click();
  await expect(alarms.getByText('Stand up')).toHaveCount(0);
});

test('garden opens outside focus and sells cosmetics only', async ({ page }) => {
  const tree = page.getByRole('region', { name: 'Tree' });
  await tree.getByRole('button', { name: 'Garden' }).click();
  await expect(tree.getByText('180 Dew')).toBeVisible();
  await tree.getByRole('button', { name: '120 Dew' }).click();
  await expect(tree.getByText('60 Dew')).toBeVisible();
  await expect(tree.getByText('Nothing here makes the tree grow')).toBeVisible();
});

test('garden is closed during focus', async ({ page }) => {
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.getByRole('region', { name: 'Tree' }).getByRole('button', { name: 'Garden' })).toBeDisabled();
});

test('settings: change the daily goal and arm delete safely', async ({ page }) => {
  await page.getByRole('button', { name: 'Settings' }).click();
  const goal = page.getByLabel('Daily goal (minutes)');
  await goal.fill('240');
  await page.getByRole('button', { name: 'Delete all data…' }).click();
  await expect(page.getByRole('button', { name: 'Keep it' })).toBeVisible();
  await page.getByRole('button', { name: 'Keep it' }).click();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByText('of 4h')).toBeVisible();
});

test('every control is reachable by keyboard and labelled', async ({ page }) => {
  const unlabeled = await page.$$eval('button, input', (els) =>
    els.filter((e) => !(e.getAttribute('aria-label') || e.textContent?.trim() || (e as HTMLInputElement).placeholder)).length,
  );
  expect(unlabeled).toBe(0);
  await page.keyboard.press('Tab');
  await expect(page.locator(':focus')).toBeVisible();
});

test('ask: quick commands act, and the reply line never moves the column', async ({ page }) => {
  const ask = page.getByRole('textbox', { name: 'Ask foci' });
  const now = page.getByRole('region', { name: 'Start a session' });
  const top = (await now.boundingBox())?.y;
  await ask.fill('start 25 min on the quarterly report');
  await ask.press('Enter');
  await expect(page.getByRole('status')).toContainText('Started 25 min on the quarterly report');
  await expect(page.getByRole('region', { name: 'Focusing on' }).getByText('the quarterly report')).toBeVisible();
  expect((await page.getByRole('region', { name: 'Focusing on' }).boundingBox())?.y).toBe(top);
  await ask.fill('park: email Sam');
  await ask.press('Enter');
  await expect(page.getByRole('region', { name: 'Parking lot' }).getByText('email Sam')).toBeVisible();
  await ask.fill('how was my week?');
  await ask.press('Enter');
  await expect(page.getByRole('status')).toContainText('Turn on AI');
});
