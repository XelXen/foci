// E2E against the mock bridge: the panel's main flows, keyboard included.
import { expect, test, type Page } from '@playwright/test';

const tab = (page: Page, name: string) => page.getByRole('tab', { name });
const region = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const hero = (page: Page) => region(page, 'Focus');
const sees = (page: Page) => region(page, 'What foci sees');
const goal = (page: Page) => page.getByLabel('What are you focusing on?');
const pearls = (page: Page) => page.getByTitle('Pearls', { exact: true });

async function open(page: Page, query = '') {
  await page.goto(`/panel.html${query}`);
  await expect(page.getByText('Start a dive')).toBeVisible();
}

async function startFocus(page: Page, intent = 'Ship the release') {
  await goal(page).fill(intent);
  await goal(page).press('Enter');
  await expect(hero(page).getByText(intent)).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 900 });
  await open(page);
});

test('a session: focus, break, resume, end, look back, then hatch into the Deep', async ({ page }) => {
  await page.getByRole('button', { name: /^25/ }).click();
  await startFocus(page);
  await expect(hero(page).getByText(/^2[45]:\d\d$/)).toBeVisible();
  await page.getByRole('button', { name: 'Break' }).click();
  await page.getByRole('button', { name: 'Back to work' }).click();
  await expect(hero(page).getByText('1 block done')).toBeVisible();
  await page.getByRole('button', { name: 'End' }).click();
  const recap = page.getByRole('dialog', { name: 'Session complete' });
  await expect(recap.getByText('Ship the release')).toBeVisible();
  await recap.getByRole('group', { name: 'How did it feel?' }).getByRole('button', { name: 'Good' }).click();
  await expect(recap).toHaveCount(0);
  await region(page, 'An egg is ready').getByRole('button', { name: 'Hatch', exact: true }).click();
  const reveal = page.getByRole('dialog', { name: 'A creature hatched' });
  await expect(reveal.getByText('founder of a new family')).toBeVisible();
  await expect(reveal.getByLabel('While you focused')).toContainText('young born');
  await reveal.getByRole('button', { name: 'Release into the Deep' }).click();
  await expect(tab(page, 'Deep')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('img', { name: 'Your tank: 15 creatures' })).toBeVisible();
  await expect(region(page, 'Chronicle')).toContainText('hatched and founded a family');
});

test('the start form: type at once, see how the goal reads, pick a last goal, set your own length', async ({ page }) => {
  await expect(goal(page)).toBeFocused();
  await expect(hero(page)).toContainText('Your goal decides what counts as work.');
  await page.keyboard.type('Write the biology essay');
  await expect(hero(page)).toContainText('Reads as writing and studying. Pages on “biology” count too.');
  await page.getByRole('group', { name: 'Your tasks and last goals' }).getByRole('button', { name: 'Fix the login bug' }).click();
  await expect(goal(page)).toHaveValue('Fix the login bug');
  await expect(goal(page)).toBeFocused();
  const own = page.getByLabel('Your own length in minutes');
  await own.fill('35');
  await expect(page.getByRole('button', { name: /^50/ })).toHaveAttribute('aria-pressed', 'false');
  await page.getByRole('button', { name: 'Start focus' }).click();
  await expect(hero(page).getByText('Fix the login bug')).toBeVisible();
  await expect(hero(page).getByText(/^3[45]:\d\d$/)).toBeVisible();
});

test('a correction counts for goals like this, then for every goal, and can be taken back', async ({ page }) => {
  await startFocus(page);
  await expect(sees(page)).toContainText('A work tool');
  await sees(page).getByRole('button', { name: 'Not work' }).click();
  await expect(sees(page)).toContainText('Got it. Not work for goals like this');
  await sees(page).getByRole('button', { name: 'Always' }).click();
  await expect(sees(page)).toContainText('Got it. Not work for every goal');
  await page.getByRole('button', { name: 'Settings' }).click();
  const said = region(page, 'What you told foci');
  await expect(said).toContainText('Not work for every goal');
  await said.getByRole('button', { name: 'Forget VS Code' }).click();
  await expect(said).toContainText('Your goal decides what counts as work.');
});

test('what foci sees says why, in its own words', async ({ page }) => {
  for (const [window, why, answers] of [
    ['fits', 'Fits your goal', ['Not work']],
    ['about', 'About “revolution”, like your goal', ['Not work']],
    ['beside', 'Not this goal, fine for 3 more min', ["It's work"]],
    ['lure', 'Pulls away from your goal', ["It's work"]],
    ['new', 'New to foci, so it counts', ['Not work']],
    ['music', 'The glow waits here', ["It's work", 'Not work']],
    ['call', 'On a call, so the glow waits', ["It's work", 'Not work']],
  ] as const) {
    await open(page, `?sees=${window}`);
    await startFocus(page);
    await expect(sees(page), window).toContainText(why);
    await expect(sees(page).getByRole('button'), window).toHaveText([...answers]);
  }
});

test('"Neutral", which older versions asked for, is still called that', async ({ page }) => {
  await open(page, '?sees=music');
  await startFocus(page);
  await page.evaluate(() => {
    const { api } = (window as unknown as { __mock: { api: { setCorrection(place: string, goal: null, label: string): Promise<unknown> } } }).__mock;
    return api.setCorrection('spotify', null, 'neutral');
  });
  await expect(sees(page)).toContainText("You said it's neutral");
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(region(page, 'What you told foci')).toContainText('Neutral for every goal');
});

test('back from being away, one tap says whether that was work', async ({ page }) => {
  await open(page, '?away=24');
  await startFocus(page);
  await expect(sees(page)).toContainText('You were away 24 min');
  await sees(page).getByRole('button', { name: 'It was' }).click();
  await expect(sees(page)).toContainText('VS Code');
});

test('a thought parked during a dive waits in Plan', async ({ page }) => {
  await startFocus(page);
  const park = page.getByLabel('Park a thought');
  await expect(park).toBeFocused();
  await page.keyboard.type('Call the bank');
  await page.keyboard.press('Enter');
  await expect(park).toHaveAttribute('placeholder', 'Parked. It waits for you in Plan.');
  await expect(park).toHaveValue('');
  await tab(page, 'Plan').click();
  await expect(region(page, 'Inbox').getByText('Call the bank')).toBeVisible();
});

test('sounds start from a tap and end with the session', async ({ page }) => {
  await startFocus(page);
  const sound = page.getByRole('group', { name: 'Sound' });
  await expect(page.getByLabel('Volume')).toBeDisabled();
  await sound.getByRole('button', { name: 'Rain' }).click();
  await expect(sound.getByRole('button', { name: 'Rain' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByLabel('Volume')).toBeEnabled();
  await page.getByRole('button', { name: 'End' }).click();
  await page.getByRole('button', { name: 'Skip' }).click();
  await startFocus(page, 'The next one');
  await expect(sound.getByRole('button', { name: 'Silent' })).toHaveAttribute('aria-pressed', 'true');
});

test('a finished quest pays once', async ({ page }) => {
  await expect(pearls(page)).toHaveText('180');
  const quests = region(page, 'Daily quests');
  await expect(quests.getByRole('button', { name: 'Claim' })).toHaveCount(2);
  await quests.getByRole('button', { name: 'Claim' }).first().click();
  await expect(pearls(page)).toHaveText('190');
  await expect(quests.getByRole('button', { name: 'Claim' })).toHaveCount(1);
  await expect(quests.getByText('1/3 · golden egg')).toBeVisible();
});

test('tasks: add one, dive on it, check it off', async ({ page }) => {
  await tab(page, 'Plan').click();
  const tasks = region(page, 'Tasks');
  await tasks.getByLabel('New task').fill('Write the tests');
  await tasks.getByRole('button', { name: 'More blocks' }).click();
  await tasks.getByRole('button', { name: 'Add task' }).click();
  await expect(tasks.getByText('Write the tests')).toBeVisible();
  await tasks.getByRole('button', { name: 'Focus on Write the tests' }).click();
  await expect(tab(page, 'Home')).toHaveAttribute('aria-selected', 'true');
  await expect(hero(page).getByText('Write the tests')).toBeVisible();
  await expect(hero(page).getByText('Block 1 of 2')).toBeVisible();
  await tab(page, 'Plan').click();
  await expect(tasks.getByText('Diving now')).toBeVisible();
  await tasks.getByRole('checkbox', { name: 'Done: Write the tests' }).click();
  await expect(tasks.getByRole('button', { name: /Show done/ })).toBeVisible();
});

test('inbox: park a thought, then make it a task', async ({ page }) => {
  await tab(page, 'Plan').click();
  const inbox = region(page, 'Inbox');
  await inbox.getByLabel('Park a thought').fill('email Sam about the invoice');
  await inbox.getByLabel('Park a thought').press('Enter');
  await expect(inbox.getByText('email Sam about the invoice')).toBeVisible();
  await inbox.getByRole('button', { name: 'Make it a task' }).click();
  await expect(inbox.getByText('email Sam about the invoice')).toHaveCount(0);
  await expect(region(page, 'Tasks').getByText('email Sam about the invoice')).toBeVisible();
});

test('reminders', async ({ page }) => {
  await tab(page, 'Plan').click();
  const r = region(page, 'Reminders');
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

test('the tank explains itself until the first tap', async ({ page }) => {
  await tab(page, 'Deep').click();
  const hint = page.getByText('Tap a creature to meet it');
  await expect(hint).toBeVisible();
  await page.getByRole('img', { name: /Your tank/ }).click({ position: { x: 20, y: 60 } });
  await expect(hint).toHaveCount(0);
});

test('stats: the days, where the time went, and a dive to look back on', async ({ page }) => {
  await tab(page, 'Stats').click();
  const days = region(page, 'Last 7 days');
  await expect(days).toBeVisible();
  await expect(page.getByText('Lifetime focus')).toBeVisible();
  await expect(region(page, 'When you focus')).toContainText('Best from 10:00 to 11:00');
  await expect(region(page, 'Where the time went')).toContainText('YouTube');
  // The core sends fractional minutes; the hover shows whole ones.
  await days.locator('svg g').first().hover();
  await expect(days.getByText(/^\w{3}: 1h 35m · week before 1h 20m$/)).toBeVisible();
  await region(page, 'Your dives').getByRole('button', { name: /History essay/ }).click();
  const dive = page.getByRole('dialog', { name: 'A dive' });
  await expect(dive.getByText('History essay', { exact: true })).toBeVisible();
  await dive.getByRole('button', { name: 'Great' }).click();
  await expect(dive.getByRole('button', { name: 'Great' })).toHaveAttribute('aria-pressed', 'true');
});

test('settings: change the daily goal and arm delete safely', async ({ page }) => {
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByLabel('Daily goal (minutes)').fill('240');
  await page.getByRole('button', { name: 'Delete all data…' }).click();
  await expect(page.getByRole('button', { name: 'Delete everything' })).toBeVisible();
  await page.getByRole('button', { name: 'Keep it' }).click();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByText('of 4h')).toBeVisible();
});

test('settings: a number can be typed key by key', async ({ page }) => {
  await page.getByRole('button', { name: 'Settings' }).click();
  const target = page.getByLabel('Daily goal (minutes)');
  await target.fill('');
  await target.pressSequentially('45');
  await expect(target).toHaveValue('45');
  await target.fill('5');
  await target.blur();
  await expect(target).toHaveValue('15');
});

test('every control is reachable by keyboard and labelled', async ({ page }) => {
  const check = async (where: string) => {
    const unlabelled = await page.$$eval('button, input', (els) =>
      els.filter((e) => !(e.getAttribute('aria-label') || e.textContent?.trim())).map((e) => e.outerHTML.slice(0, 120)),
    );
    expect(unlabelled, where).toEqual([]);
  };
  await page.keyboard.press('Tab');
  await expect(page.locator(':focus')).toBeVisible();
  for (const t of ['Home', 'Deep', 'Plan', 'Stats']) {
    await tab(page, t).click();
    await check(t);
  }
  await page.getByRole('button', { name: 'Settings' }).click();
  await check('Settings');
  await page.getByRole('button', { name: 'Done' }).click();
  await tab(page, 'Home').click();
  await startFocus(page);
  await check('a session');
});

test('ask: quick commands act, and the reply line never moves the column', async ({ page }) => {
  await tab(page, 'Plan').click();
  const ask = page.getByRole('textbox', { name: 'Ask foci' });
  const tasks = region(page, 'Tasks');
  const top = (await tasks.boundingBox())?.y;
  await ask.fill('park: email Sam');
  await ask.press('Enter');
  await expect(page.getByRole('status')).toContainText('Parked');
  await expect(region(page, 'Inbox').getByText('email Sam')).toBeVisible();
  await ask.fill('what can you do?');
  await ask.press('Enter');
  await expect(page.getByRole('status')).toContainText('Try “start 25 min on the report”');
  expect((await tasks.boundingBox())?.y).toBe(top);
  await ask.fill('start 25 min on the quarterly report');
  await ask.press('Enter');
  await expect(page.getByRole('status')).toContainText('Started 25 min on the quarterly report');
  await tab(page, 'Home').click();
  await expect(hero(page).getByText('the quarterly report')).toBeVisible();
});
