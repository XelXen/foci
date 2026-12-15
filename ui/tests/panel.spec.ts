// E2E against the mock bridge: the panel's main flows (foci 2, ADR 0008),
// keyboard included.
import { expect, test, type Page } from '@playwright/test';

const tab = (page: Page, name: string) => page.getByRole('tab', { name });
const hero = (page: Page) => page.getByRole('region', { name: 'Focus', exact: true });
const pearls = (page: Page) => page.getByTitle('Pearls');

async function startFocus(page: Page, intent = 'Ship the release') {
  await page.getByLabel('What are you focusing on?').fill(intent);
  await page.getByLabel('What are you focusing on?').press('Enter');
  await expect(hero(page).getByText(intent)).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 900 });
  await page.goto('/panel.html');
  await expect(page.getByText('Start a dive')).toBeVisible();
});

test('a session: focus, break, resume, end, reflect, then hatch into the Deep', async ({ page }) => {
  await page.getByRole('button', { name: /^25/ }).click();
  await startFocus(page);
  await expect(hero(page).getByText(/^2[45]:\d\d$/)).toBeVisible();
  await page.getByRole('button', { name: 'Break' }).click();
  await page.getByRole('button', { name: 'Back to work' }).click();
  await page.getByRole('button', { name: 'End' }).click();
  const reflect = page.getByRole('dialog', { name: 'Session complete' });
  await expect(reflect.getByText('Ship the release')).toBeVisible();
  await reflect.getByRole('button', { name: 'Good' }).click();
  await expect(reflect).toHaveCount(0);
  await page.getByRole('button', { name: 'Hatch', exact: true }).click();
  const reveal = page.getByRole('dialog', { name: 'A creature hatched' });
  await expect(reveal.getByText('founder of a new family')).toBeVisible();
  await expect(reveal.getByLabel('While you focused')).toContainText('young born');
  await reveal.getByRole('button', { name: 'Release into the Deep' }).click();
  await expect(tab(page, 'Deep')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('img', { name: 'Your tank: 15 creatures' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Chronicle' })).toContainText('hatched and founded a family');
});

test('one-tap correction while focusing', async ({ page }) => {
  await startFocus(page);
  const sees = page.getByRole('region', { name: 'What foci sees' });
  await sees.getByRole('button', { name: 'Not work' }).click();
  await expect(sees.getByText('Drifting')).toBeVisible();
  await expect(sees.getByRole('button', { name: "It's work" })).toBeVisible();
});

test('a finished quest pays once', async ({ page }) => {
  await expect(pearls(page)).toHaveText('180');
  const quests = page.getByRole('region', { name: 'Daily quests' });
  await expect(quests.getByRole('button', { name: 'Claim' })).toHaveCount(2);
  await quests.getByRole('button', { name: 'Claim' }).first().click();
  await expect(pearls(page)).toHaveText('190');
  await expect(quests.getByRole('button', { name: 'Claim' })).toHaveCount(1);
  await expect(quests.getByText('1/3 · golden egg')).toBeVisible();
});

test('tasks: add one, dive on it, check it off', async ({ page }) => {
  await tab(page, 'Plan').click();
  const tasks = page.getByRole('region', { name: 'Tasks' });
  await tasks.getByLabel('New task').fill('Write the tests');
  await tasks.getByRole('button', { name: 'More blocks' }).click();
  await tasks.getByRole('button', { name: 'Add task' }).click();
  await expect(tasks.getByText('Write the tests')).toBeVisible();
  await tasks.getByRole('button', { name: 'Focus on Write the tests' }).click();
  await expect(tab(page, 'Home')).toHaveAttribute('aria-selected', 'true');
  await expect(hero(page).getByText('Write the tests')).toBeVisible();
  await tab(page, 'Plan').click();
  await expect(tasks.getByText('Diving now')).toBeVisible();
  await tasks.getByRole('checkbox', { name: 'Done: Write the tests' }).click();
  await expect(tasks.getByRole('button', { name: /Show done/ })).toBeVisible();
});

test('inbox: park a thought, then make it a task', async ({ page }) => {
  await tab(page, 'Plan').click();
  const inbox = page.getByRole('region', { name: 'Inbox' });
  await inbox.getByLabel('Park a thought').fill('email Sam about the invoice');
  await inbox.getByLabel('Park a thought').press('Enter');
  await expect(inbox.getByText('email Sam about the invoice')).toBeVisible();
  await inbox.getByRole('button', { name: 'Make it a task' }).click();
  await expect(inbox.getByText('email Sam about the invoice')).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Tasks' }).getByText('email Sam about the invoice')).toBeVisible();
});

test('reminders', async ({ page }) => {
  await tab(page, 'Plan').click();
  const r = page.getByRole('region', { name: 'Reminders' });
  await r.getByLabel('Reminder', { exact: true }).fill('Stand up');
  await r.getByLabel('Minutes from now').fill('30');
  await r.getByRole('button', { name: 'Add reminder' }).click();
  await expect(r.getByText('Stand up')).toBeVisible();
  await r.getByRole('button', { name: 'Delete Stand up' }).click();
  await expect(r.getByText('Stand up')).toHaveCount(0);
});

test('decor is cosmetic, bought with pearls, and the shop shuts during focus', async ({ page }) => {
  await tab(page, 'Deep').click();
  const depth = page.getByText(/^26\.0 h/);
  await expect(depth).toBeVisible();
  await page.getByRole('button', { name: 'Decor' }).click();
  await expect(page.getByText('Decor is just for looks')).toBeVisible();
  await page.getByRole('button', { name: '90', exact: true }).click();
  await expect(pearls(page)).toHaveText('90');
  await expect(depth).toBeVisible();
  await tab(page, 'Home').click();
  await startFocus(page);
  await tab(page, 'Deep').click();
  await page.getByRole('button', { name: 'Decor' }).click();
  await expect(page.getByText('The shop opens between sessions')).toBeVisible();
  await expect(page.getByRole('button', { name: '120', exact: true })).toBeDisabled();
});

test('the field guide opens a species card', async ({ page }) => {
  await tab(page, 'Deep').click();
  await page.getByRole('button', { name: 'Field guide' }).click();
  const tile = page.locator('.guide__tile[data-found="true"]').first();
  const name = (await tile.getAttribute('aria-label')) ?? '';
  await tile.click();
  const card = page.getByRole('dialog', { name: 'Creature' });
  await expect(card.getByText(name, { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(card).toHaveCount(0);
});

test('stats', async ({ page }) => {
  await tab(page, 'Stats').click();
  await expect(page.getByRole('region', { name: 'This week' })).toBeVisible();
  await expect(page.getByText('Lifetime focus')).toBeVisible();
  await expect(page.getByText('Peak 10:00–11:00')).toBeVisible();
  // The core sends fractional minutes; the hover shows whole ones.
  await page.getByRole('region', { name: 'This week' }).locator('svg g').first().hover();
  await expect(page.getByText('Mon: 1h 35m · last week 1h 20m')).toBeVisible();
});

test('settings: change the daily goal and arm delete safely', async ({ page }) => {
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByLabel('Daily goal (minutes)').fill('240');
  await page.getByRole('button', { name: 'Delete all data…' }).click();
  await expect(page.getByRole('button', { name: 'Keep it' })).toBeVisible();
  await page.getByRole('button', { name: 'Keep it' }).click();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByText('of 4h')).toBeVisible();
});

test('settings: a number can be typed key by key', async ({ page }) => {
  await page.getByRole('button', { name: 'Settings' }).click();
  const goal = page.getByLabel('Daily goal (minutes)');
  await goal.fill('');
  await goal.pressSequentially('45');
  await expect(goal).toHaveValue('45');
  await goal.fill('5');
  await goal.blur();
  await expect(goal).toHaveValue('15');
});

test('every control is reachable by keyboard and labelled', async ({ page }) => {
  await page.keyboard.press('Tab');
  await expect(page.locator(':focus')).toBeVisible();
  for (const t of ['Home', 'Deep', 'Plan', 'Stats']) {
    await tab(page, t).click();
    const unlabeled = await page.$$eval('button, input', (els) =>
      els.filter((e) => !(e.getAttribute('aria-label') || e.textContent?.trim() || (e as HTMLInputElement).placeholder)).length,
    );
    expect(unlabeled, t).toBe(0);
  }
});

test('ask: quick commands act, and the reply line never moves the column', async ({ page }) => {
  await tab(page, 'Plan').click();
  const ask = page.getByRole('textbox', { name: 'Ask foci' });
  const tasks = page.getByRole('region', { name: 'Tasks' });
  const top = (await tasks.boundingBox())?.y;
  await ask.fill('park: email Sam');
  await ask.press('Enter');
  await expect(page.getByRole('status')).toContainText('Parked');
  await expect(page.getByRole('region', { name: 'Inbox' }).getByText('email Sam')).toBeVisible();
  expect((await tasks.boundingBox())?.y).toBe(top);
  await ask.fill('start 25 min on the quarterly report');
  await ask.press('Enter');
  await expect(page.getByRole('status')).toContainText('Started 25 min on the quarterly report');
  await tab(page, 'Home').click();
  await expect(hero(page).getByText('the quarterly report')).toBeVisible();
});
