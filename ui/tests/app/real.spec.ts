// The PLAN.md Phase 2 gate flow on the real app: reveal → pill → panel →
// start timer → pin → unpin → end. The edge push itself is covered by the
// detector's unit tests and the Spike 2 probe; here the shell reveals the
// pill through the same command the edge thread uses.
import { chromium, expect, test, type Browser, type Page } from '@playwright/test';
import { CDP } from './launch';

let browser: Browser;
const pages = new Map<string, Page>();
const page = (name: string): Page => {
  const p = pages.get(name);
  if (!p) throw new Error(`no ${name} window`);
  return p;
};

type Invoke = (cmd: string, args?: Record<string, unknown>) => Promise<unknown>;
const invoke = (p: Page, cmd: string, args: Record<string, unknown> = {}) =>
  p.evaluate(([c, a]) => (window as unknown as { __TAURI_INTERNALS__: { invoke: Invoke } }).__TAURI_INTERNALS__.invoke(c as string, a as Record<string, unknown>), [cmd, args] as const);

test.beforeAll(async () => {
  browser = await chromium.connectOverCDP(CDP);
  for (const p of browser.contexts().flatMap((c) => c.pages())) {
    const name = /\/(\w+)\.html/.exec(p.url())?.[1];
    if (name) pages.set(name, p);
  }
  expect([...pages.keys()].sort()).toEqual(['glow', 'panel', 'pill']);
});

test.afterAll(async () => {
  await browser?.close();
});

test('first run opens the panel on the welcome; quick setup finishes it', async () => {
  const panel = page('panel');
  expect(((await invoke(panel, 'get_settings')) as { onboarded: boolean }).onboarded).toBe(false);
  await expect(panel.getByText('Have you used foci before?')).toBeVisible({ timeout: 5000 });
  await panel.getByRole('button', { name: /I've used it/ }).click();
  await panel.getByRole('button', { name: 'Done' }).click();
  await expect(panel.getByRole('region', { name: 'Start a session' })).toBeVisible();
  await expect.poll(async () => ((await invoke(panel, 'get_settings')) as { onboarded: boolean }).onboarded).toBe(true);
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

test('reveal → pill → panel → start → pin → unpin → end', async () => {
  const [pill, panel, glow] = [page('pill'), page('panel'), page('glow')];
  await invoke(pill, 'show_surface', { surface: 'pill' });
  const button = pill.getByRole('button', { name: 'Open foci' });
  await expect(button).toHaveCSS('opacity', '1', { timeout: 1000 });
  await button.click(); // before the 1.2 s retract
  await expect(panel.getByRole('region', { name: 'Start a session' })).toBeVisible();
  await panel.getByLabel('What are you focusing on?').fill('Real app check');
  await panel.getByRole('button', { name: '25 min' }).click();
  await panel.getByLabel('What are you focusing on?').press('Enter');
  await expect(panel.getByRole('region', { name: 'Focusing on' }).getByText('Real app check')).toBeVisible();

  const state = (await invoke(panel, 'get_state')) as { session: { intent: string; block: { plannedMs: number } } | null };
  expect(state.session?.intent).toBe('Real app check');
  expect(state.session?.block.plannedMs).toBe(25 * 60_000);
  expect(((await invoke(glow, 'get_glow_state')) as { phase: string }).phase).toBe('focus');
  expect(typeof (await invoke(glow, 'get_ink'))).toBe('boolean');

  await panel.getByRole('button', { name: 'Pin to edge' }).click();
  await expect(pill.locator('.pill[data-pinned]')).toBeVisible();
  expect(((await invoke(panel, 'get_state')) as { pinned: { kind: string } | null }).pinned?.kind).toBe('timer');

  await panel.getByRole('button', { name: 'Unpin' }).click();
  await expect.poll(async () => ((await invoke(panel, 'get_state')) as { pinned: unknown }).pinned).toBeNull();

  await panel.getByRole('button', { name: 'End session' }).click();
  await expect(panel.getByRole('region', { name: 'Ledger' }).getByText('Real app check')).toBeVisible();
  const ledger = (await invoke(panel, 'ledger', { day: null })) as { intent: string }[];
  expect(ledger.map((l) => l.intent)).toContain('Real app check');
});

test('ask and parking lot persist through the real store', async () => {
  const panel = page('panel');
  await invoke(panel, 'show_surface', { surface: 'panel' });
  const ask = panel.getByRole('textbox', { name: 'Ask foci' });
  await ask.fill('park: renew passport');
  await ask.press('Enter');
  await expect(panel.getByRole('status').filter({ hasText: 'Parked' })).toBeVisible();
  const thoughts = (await invoke(panel, 'list_thoughts')) as { text: string }[];
  expect(thoughts.map((t) => t.text)).toContain('renew passport');
});
