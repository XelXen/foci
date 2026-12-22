// The shipped app, driven through its own windows: first run, the pill, a session from
// start to end, a session that outlives a crash, and what the store keeps. The push
// against the edge itself is covered by the detector's unit tests; here the shell shows
// the pill through the same command the edge thread uses.
import { chromium, expect, test, type Browser, type Page } from '@playwright/test';
import { CDP, kill, start } from './launch';

let browser: Browser;
const pages = new Map<string, Page>();
const page = (name: string): Page => {
  const p = pages.get(name);
  if (!p) throw new Error(`no ${name} window`);
  return p;
};

type Invoke = (cmd: string, args?: Record<string, unknown>) => Promise<unknown>;
const invoke = <T>(p: Page, cmd: string, args: Record<string, unknown> = {}) =>
  p.evaluate(([c, a]) => (window as unknown as { __TAURI_INTERNALS__: { invoke: Invoke } }).__TAURI_INTERNALS__.invoke(c as string, a as Record<string, unknown>), [cmd, args] as const) as Promise<T>;

interface State {
  session: { intent: string; startedAt: number; block: { kind: string; plannedMs: number } } | null;
  pinned: boolean;
}
const state = () => invoke<State>(page('panel'), 'get_state');
const settings = () => invoke<{ onboarded: boolean; workMinutes: number }>(page('panel'), 'get_settings');

async function connect() {
  browser = await chromium.connectOverCDP(CDP);
  pages.clear();
  for (const p of browser.contexts().flatMap((c) => c.pages())) {
    const name = /\/(\w+)\.html/.exec(p.url())?.[1];
    if (name) pages.set(name, p);
  }
  expect([...pages.keys()].sort()).toEqual(['glow', 'panel', 'pill']);
}

test.beforeAll(connect);
test.afterAll(async () => {
  await browser?.close();
});

test('first run opens the panel on the welcome; quick setup finishes it', async () => {
  const panel = page('panel');
  expect((await settings()).onboarded).toBe(false);
  await expect(panel.getByText('Have you used foci before?')).toBeVisible({ timeout: 5000 });
  await panel.getByRole('button', { name: /I've used it/ }).click();
  await panel.getByRole('button', { name: 'Done' }).click();
  await expect(panel.getByText('Start a dive')).toBeVisible();
  await expect.poll(async () => (await settings()).onboarded).toBe(true);
  await invoke(panel, 'hide_surface', { surface: 'panel' });
});

test('a revealed pill retracts when the cursor is not near it; the glow follows', async () => {
  const pill = page('pill');
  const glow = page('glow').locator('.glow');
  const button = pill.getByRole('button', { name: 'Open foci' });
  await expect(glow).not.toHaveAttribute('data-pill');
  await invoke(pill, 'show_surface', { surface: 'pill' });
  await expect(button).toHaveCSS('opacity', '1', { timeout: 1000 });
  // The light has gathered into the pill.
  await expect(glow).toHaveAttribute('data-pill', 'out');
  // The real cursor is elsewhere, so the edge thread retracts it (1.2 s)...
  await expect(button).toHaveCSS('opacity', '0', { timeout: 3000 });
  // ...and the light spills back along the edge.
  await expect(glow).not.toHaveAttribute('data-pill');
  await expect(page('glow').locator('.glow__morph')).toHaveCSS('opacity', '1', { timeout: 2000 });
});

test('a click on the pill opens the panel, or closes it, and never both', async () => {
  const [pill, panel] = [page('pill'), page('panel')];
  const click = () => invoke(pill, 'show_surface', { surface: 'panel' });
  const shown = () => invoke<boolean>(panel, 'plugin:window|is_visible', { label: 'panel' });
  await click();
  await expect.poll(shown).toBe(true);
  // The click takes the focus first, which closes the panel, and arrives after that.
  await invoke(panel, 'hide_surface', { surface: 'panel' });
  await click();
  await expect.poll(shown).toBe(false);
  await expect(panel.locator('.panel2')).toHaveCSS('opacity', '0');
  await panel.waitForTimeout(400);
  await click();
  await expect.poll(shown).toBe(true);
  await expect(panel.locator('.panel2')).toHaveCSS('opacity', '1');
  await invoke(panel, 'hide_surface', { surface: 'panel' });
});

test('reveal → pill → panel → start → pin → unpin → end', async () => {
  const [pill, panel, glow] = [page('pill'), page('panel'), page('glow')];
  await invoke(pill, 'show_surface', { surface: 'pill' });
  const button = pill.getByRole('button', { name: 'Open foci' });
  await expect(button).toHaveCSS('opacity', '1', { timeout: 1000 });
  await button.click(); // before the 1.2 s retract
  await expect(panel.getByText('Start a dive')).toBeVisible();
  const goal = panel.getByLabel('What are you focusing on?');
  await goal.fill('Write the biology essay');
  // The real core reads the goal while it is typed.
  await expect(panel.getByText('Reads as writing and studying. Pages on “biology” count too.')).toBeVisible();
  await panel.getByRole('button', { name: /^25/ }).click();
  await goal.press('Enter');
  await expect(panel.getByRole('region', { name: 'Focus', exact: true }).getByText('Write the biology essay')).toBeVisible();

  const { session } = await state();
  expect(session?.intent).toBe('Write the biology essay');
  expect(session?.block.plannedMs).toBe(25 * 60_000);
  expect((await settings()).workMinutes).toBe(25); // offered again next time
  expect((await invoke<{ phase: string }>(glow, 'get_glow_state')).phase).toBe('focus');
  expect(typeof (await invoke(glow, 'get_ink'))).toBe('boolean');

  await panel.getByRole('button', { name: 'Pin to edge' }).click();
  await expect(pill.locator('.pill[data-pinned]')).toBeVisible();
  expect((await state()).pinned).toBe(true);
  await panel.getByRole('button', { name: 'Unpin from edge' }).click();
  await expect.poll(async () => (await state()).pinned).toBe(false);

  // A few seconds were a slip, not a session: nothing is filed, nothing to recap.
  await panel.getByRole('button', { name: 'End', exact: true }).click();
  await expect(panel.getByText('Start a dive')).toBeVisible();
  await expect(panel.getByRole('dialog', { name: 'Session complete' })).toBeHidden();
  expect((await invoke<{ recent: unknown[] }>(panel, 'insights')).recent).toEqual([]);
});

test('a session goes on after foci was killed in the middle of it', async () => {
  await invoke(page('panel'), 'start_session', { intent: 'Learn Rust lifetimes', minutes: 50, task: null });
  const before = (await state()).session;
  await browser.close();
  await kill();
  await start();
  await connect();
  const { session } = await state();
  expect(session?.intent).toBe('Learn Rust lifetimes');
  expect(session?.startedAt).toBe(before?.startedAt);
  expect(session?.block).toMatchObject({ kind: 'work', plannedMs: 50 * 60_000 });
  await invoke(page('panel'), 'show_surface', { surface: 'panel' });
  await expect(page('panel').getByRole('region', { name: 'Focus', exact: true }).getByText('Learn Rust lifetimes')).toBeVisible();
  await page('panel').getByRole('button', { name: 'End', exact: true }).click();
  await invoke(page('panel'), 'dismiss_recap'); // on a slow machine it was long enough to file
  await expect(page('panel').getByText('Start a dive')).toBeVisible();
});

test('what you say about a place holds for goals like it, until you take it back', async () => {
  const panel = page('panel');
  type Said = { place: string; name: string; goal: string | null; label: string }[];
  const said = await invoke<Said>(panel, 'set_correction', { place: 'youtube.com', goal: 'Learn Rust lifetimes', label: 'onTask' });
  expect(said).toMatchObject([{ name: 'YouTube', goal: 'Learn Rust lifetimes', label: 'onTask' }]);
  await panel.getByRole('button', { name: 'Settings' }).click();
  await expect(panel.getByRole('region', { name: 'What you told foci' }).getByText('YouTube')).toBeVisible();
  expect(await invoke<Said>(panel, 'remove_correction', { place: 'youtube.com', goal: 'Learn Rust lifetimes' })).toEqual([]);
  await panel.getByRole('button', { name: 'Done' }).click();
});

test('ask and parking lot persist through the real store', async () => {
  const panel = page('panel');
  await invoke(panel, 'show_surface', { surface: 'panel' });
  await panel.getByRole('tab', { name: 'Plan' }).click();
  const ask = panel.getByRole('textbox', { name: 'Ask foci' });
  await ask.fill('park: renew passport');
  await ask.press('Enter');
  await expect(panel.getByRole('status').filter({ hasText: 'Parked' })).toBeVisible();
  const thoughts = await invoke<{ text: string }[]>(panel, 'list_thoughts');
  expect(thoughts.map((t) => t.text)).toContain('renew passport');
});

test('ask runs a whole session, and ends none by mistake', async () => {
  const panel = page('panel');
  await panel.getByRole('tab', { name: 'Plan' }).click();
  const box = panel.getByRole('textbox', { name: 'Ask foci' });
  const ask = async (text: string, answer: string) => {
    await box.fill(text);
    await box.press('Enter');
    await expect(panel.locator('.ask__reply')).toContainText(answer);
  };
  await ask('start 25 on the essay', 'Started 25 min on the essay');
  await ask('5 more min', '5 min more for this block');
  expect((await state()).session).toMatchObject({ intent: 'the essay', block: { plannedMs: 30 * 60_000 } });
  await ask('finish the report', 'Try “start 25 min on the report”'); // no AI here to ask
  await ask('take a 10 min break', 'Break, 10 min');
  expect((await state()).session?.block.kind).toBe('break');
  await ask('end the break', 'Back to work');
  expect((await state()).session?.block.kind).toBe('work');
  await ask('remind me to call Sam', 'When?');
  await ask('remind me in 90 min to call Sam', 'Reminder at ');
  await ask('done', 'Ended: 0 min focused');
  expect((await state()).session).toBeNull();
});

test('the Deep and tasks come from the real core and store', async () => {
  const panel = page('panel');
  const deep = await invoke<{ zones: unknown[]; species: unknown[]; quests: unknown[]; pity: number }>(panel, 'get_deep');
  expect(deep.zones).toHaveLength(7);
  expect(deep.species).toHaveLength(40);
  expect(deep.quests).toHaveLength(3);
  expect(deep.pity).toBe(10);
  const tasks = await invoke<{ title: string; estBlocks: number }[]>(panel, 'add_task', { title: 'Real task', estBlocks: 2 });
  expect(tasks.find((t) => t.title === 'Real task')?.estBlocks).toBe(2);
  await panel.getByRole('tab', { name: 'Deep' }).click();
  await expect(panel.getByRole('img', { name: /Your tank/ })).toBeVisible();
});

test('no window has anything to complain about', async () => {
  const errors: string[] = [];
  for (const [name, p] of pages) {
    p.on('console', (m) => m.type() === 'error' && errors.push(`${name}: ${m.text()}`));
    p.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
    await p.reload();
  }
  await expect(page('panel').getByRole('tab', { name: 'Home' })).toBeVisible();
  expect(errors).toEqual([]);
});
