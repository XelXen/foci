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
  const titles = ['A light that shows your drift', 'Your goal decides', 'Push against the edge', 'One tap when it gets it wrong', 'Every block hatches a creature', 'Stays on this PC'];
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
  await expect(page.getByRole('heading', { name: 'Try a first dive?' })).toBeVisible();
  await page.getByLabel('What are you focusing on?').fill('Write the report');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Focus', exact: true }).getByText('Write the report')).toBeVisible();
  await expect(welcome(page)).toHaveCount(0);
});

test('the tour is hands-on: drift, a goal and its windows, the edge, a correction, a hatch', async ({ page }) => {
  await page.getByRole('button', { name: /I'm new/ }).click();
  const glow = page.locator('.panel2__sea .glow');
  const depth = page.locator('.tour__depth');
  await expect(depth).toContainText('Sunlit Shallows');
  await page.getByLabel('Time off task').fill('120');
  await expect(glow).toHaveAttribute('data-drift', '0.83');
  await expect(page.getByText('Ember: well off task')).toBeVisible();

  await page.getByRole('button', { name: 'Next' }).click();
  await expect(depth).toContainText('40 m · Coral Gardens');
  // The same video is work for one goal and a detour from the next.
  await expect(page.getByRole('radio', { name: /YouTube/ })).toContainText('Work');
  await expect(page.getByText('About “rust”, like your goal')).toBeVisible();
  await page.getByRole('button', { name: 'Clear my inbox' }).click();
  await expect(page.getByRole('radio', { name: /YouTube/ })).toContainText('Beside it');
  await expect(page.getByRole('radio', { name: /Gmail/ })).toContainText('Work');
  await page.getByRole('radio', { name: /Reddit/ }).click();
  await expect(page.getByText('Pulls away from any goal like yours')).toBeVisible();
  await expect(glow).toHaveAttribute('data-drift', '0.80');

  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Show me' }).click();
  await page.getByRole('button', { name: 'Open foci' }).click();
  await expect(page.getByText('That click opens this panel')).toBeVisible();

  await page.getByRole('button', { name: 'Next' }).click();
  await expect(glow).toHaveAttribute('data-drift', '0.62');
  await page.getByRole('button', { name: "It's work" }).click();
  await expect(page.getByText('Got it. Pinterest is work for goals like this one, and the glow cools.')).toBeVisible();
  await expect(glow).toHaveAttribute('data-drift', '0.00');

  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Hatch the egg' }).click();
  await expect(page.getByText('joined your tank')).toBeVisible();

  await page.getByRole('button', { name: 'Next' }).click();
  await expect(depth).toContainText('The Abyss');
});

test('new user can say "not now" to the first dive', async ({ page }) => {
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

test('every step fits a short screen, in the panel it gets there', async ({ page }) => {
  // The panel on a 768p screen at 125% (shell.rs: panel_height).
  await page.setViewportSize({ width: 420, height: 542 });
  await page.getByRole('button', { name: /I'm new/ }).click();
  for (let i = 0; i < 6; i++) {
    const cut = await page.evaluate(() => {
      const inside = (el: Element | null, box: Element | null) => {
        const [a, b] = [el?.getBoundingClientRect(), box?.getBoundingClientRect()];
        return !a || !b || (a.top >= b.top - 1 && a.bottom <= b.bottom + 1);
      };
      const words = document.querySelector('.welcome__body')!;
      return { scene: !inside(document.querySelector('.scene'), document.querySelector('.tour__stage')), words: words.scrollHeight > words.clientHeight + 1 };
    });
    expect(cut, `step ${i + 1}`).toEqual({ scene: false, words: false });
    await page.getByRole('button', { name: i < 5 ? 'Next' : 'Got it' }).click();
  }
  await expect(page.getByRole('button', { name: 'Start', exact: true })).toBeInViewport({ ratio: 1 });
});

test('the first screen matches the baseline', async ({ page }) => {
  await page.waitForTimeout(300);
  await expect(page.locator('.panel2')).toHaveScreenshot('onboarding-ask.png', { maxDiffPixelRatio: 0.01 });
});
