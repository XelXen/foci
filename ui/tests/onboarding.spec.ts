// First run against the mock bridge: the "new or experienced?" fork, the tour,
// the first session, quick setup, and replaying the tour from Settings.
import { expect, test, type Page } from '@playwright/test';

const welcome = (page: Page) => page.getByRole('region', { name: 'Welcome to foci' });

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 740 });
  await page.goto('/panel.html?firstrun');
  await expect(welcome(page).getByText('Have you used foci before?')).toBeVisible();
});

test('new user: six-step tour, then a first session', async ({ page }) => {
  await page.getByRole('button', { name: /I'm new/ }).click();
  const titles = ['A light that shows your drift', 'It looks at the window in front', 'Push against the edge', 'One tap when it guesses wrong', 'Every block hatches a creature', 'Stays on this PC'];
  for (const [i, t] of titles.entries()) {
    await expect(page.getByRole('heading', { name: t })).toBeVisible();
    await expect(page.getByRole('progressbar', { name: 'Tour progress' })).toHaveAttribute('aria-valuenow', String(i + 1));
    if (i === 1) {
      // Back works, and the footer stays put from step to step.
      const y = (await page.getByRole('button', { name: 'Back' }).boundingBox())?.y;
      await page.getByRole('button', { name: 'Back' }).click();
      await expect(page.getByRole('heading', { name: titles[0]! })).toBeVisible();
      expect((await page.getByRole('button', { name: 'Back' }).boundingBox())?.y).toBe(y);
      await page.getByRole('button', { name: 'Next' }).click();
      await expect(page.getByRole('heading', { name: t })).toBeVisible();
    }
    await page.getByRole('button', { name: i < titles.length - 1 ? 'Next' : 'Got it' }).click();
  }
  await expect(page.getByRole('heading', { name: 'Try a first session?' })).toBeVisible();
  await page.getByLabel('What are you focusing on?').fill('Write the report');
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.getByRole('region', { name: 'Focus', exact: true }).getByText('Write the report')).toBeVisible();
  await expect(welcome(page)).toHaveCount(0);
});

test('new user can say "not now" to the first session', async ({ page }) => {
  await page.getByRole('button', { name: /I'm new/ }).click();
  for (let i = 0; i < 5; i++) await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Got it' }).click();
  await page.getByRole('button', { name: 'Not now' }).click();
  await expect(page.getByText('Start a dive')).toBeVisible();
});

test('experienced user: quick setup saves, then the panel', async ({ page }) => {
  await page.getByRole('button', { name: /I've used it/ }).click();
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
  await page.getByLabel('Daily goal (minutes)').fill('240');
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByText('of 4h')).toBeVisible();
});

test('quick setup: a number can be typed key by key', async ({ page }) => {
  await page.getByRole('button', { name: /I've used it/ }).click();
  const goal = page.getByLabel('Daily goal (minutes)');
  await goal.fill('');
  await goal.pressSequentially('45');
  await expect(goal).toHaveValue('45');
});

test('skip, then replay the tour from settings', async ({ page }) => {
  await page.getByRole('button', { name: 'Skip' }).click();
  await expect(page.getByText('Start a dive')).toBeVisible();
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Show the tour again' }).click();
  await expect(welcome(page).getByText('Have you used foci before?')).toBeVisible();
});

test('the first screen matches the baseline', async ({ page }) => {
  await page.waitForTimeout(300);
  await expect(page.locator('.panel2')).toHaveScreenshot('onboarding-ask.png', { maxDiffPixelRatio: 0.01 });
});
