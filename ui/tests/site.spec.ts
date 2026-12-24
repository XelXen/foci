// The website (site/), with the panel as it is now in it: what a visitor can do there. The first tests
// run without the moving sea (reduced motion), so a change to the app that breaks the page shows here.
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2' };
const wrong: string[] = [];

/** The files of site/ in a folder of their own, as on GitHub Pages; app/panel.html is the panel in development. */
async function visit(page: Page) {
  page.on('pageerror', (e) => wrong.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && m.location().url.includes('/website/')) wrong.push(`${m.text()} ${m.location().url}`); });
  await page.route((url) => url.pathname.startsWith('/website/'), async (route) => {
    const { origin, pathname, search } = new URL(route.request().url()), path = pathname.replace('/website/', '') || 'index.html';
    if (path === 'app/panel.html') return route.fulfill({ response: await route.fetch({ url: `${origin}/panel.html${search}` }) });
    try { return await route.fulfill({ body: await readFile(new URL(`../../site/${path}`, import.meta.url)), contentType: TYPES[extname(path)] ?? 'application/octet-stream' }); } catch { return route.fulfill({ status: 404 }); }
  });
  await page.route(/youtube/, (route) => route.fulfill({ body: 'the film', contentType: 'text/html' }));
  await page.goto('/website/');
}
const app = (page: Page) => page.frameLocator('iframe[title^="The foci panel"]');
const verdict = (page: Page, title: string) => page.locator('.windows li', { hasText: title });

test.beforeEach(async ({ page }) => {
  wrong.length = 0;
  await page.setViewportSize({ width: 1280, height: 800 });
  await visit(page);
});
test.afterEach(() => { expect(wrong).toEqual([]); });

test('the goal somebody types decides about the windows', async ({ page }) => {
  await page.locator('#goal').scrollIntoViewIfNeeded();
  await expect(verdict(page, 'Biology essay')).toHaveAttribute('data-is', 'work');
  await expect(verdict(page, 'Hotels in Lisbon')).not.toHaveAttribute('data-is', 'work');
  await page.locator('[data-goal] input').fill('Plan the trip to Portugal');
  await expect(verdict(page, 'Hotels in Lisbon')).toHaveAttribute('data-is', 'work');
  await expect(verdict(page, 'Try not to laugh')).toHaveAttribute('data-is', 'away');
});

test('the right edge brings the pill, the pill opens the app, Escape closes it', async ({ page }) => {
  const side = page.locator('.side');
  await page.mouse.move(900, 400);
  await page.mouse.move(1279, 400, { steps: 4 });
  await expect(side).toHaveAttribute('data-out');
  await page.locator('[data-pill]').click();
  await expect(side).toHaveAttribute('data-open');
  await app(page).getByRole('tab', { name: 'Deep' }).click();
  await expect(app(page).getByRole('tab', { name: 'Deep' })).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Escape');
  await expect(side).not.toHaveAttribute('data-open');
});

test('the words beside the app drive it, and a block starts on the goal from the page', async ({ page }) => {
  await page.locator('#goal').scrollIntoViewIfNeeded();
  await page.getByRole('button', { name: 'Fix the login bug' }).click();
  await expect(page.locator('[data-goal] input')).toHaveValue('Fix the login bug');
  await page.locator('#app').evaluate((el) => el.scrollIntoView());
  await page.getByRole('button', { name: 'See where the time went' }).click();
  await expect(app(page).getByRole('tab', { name: 'Stats' })).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('button', { name: 'Start a block' }).click();
  await expect(app(page).getByRole('region', { name: 'Focus' }).getByText('Fix the login bug')).toBeVisible();
});

test('the app on the page leaves the keyboard alone until somebody opens it', async ({ page }) => {
  const goal = page.locator('[data-goal] input'), side = page.locator('.side');
  await page.locator('#goal').evaluate((el) => window.scrollTo(0, (el as HTMLElement).offsetTop));
  await goal.fill('');
  await goal.pressSequentially('Plan the ');
  await page.locator('#goal').evaluate((el) => window.scrollTo(0, (el as HTMLElement).offsetTop + el.clientHeight * 0.6));   // the app loads now
  await expect(app(page).getByRole('tab', { name: 'Deep' })).toBeAttached();
  await page.waitForTimeout(300);
  await page.keyboard.type('trip to Portugal');
  await expect(goal).toHaveValue('Plan the trip to Portugal');
  await page.mouse.move(900, 400);
  await page.mouse.move(1279, 400, { steps: 4 });
  await page.locator('[data-pill]').click();
  await expect(side).toHaveAttribute('data-open');
  await page.keyboard.type('Write');
  await expect(app(page).getByRole('textbox', { name: 'What are you focusing on?' })).toHaveValue('Write');
});

test('the film opens on the page and stops when it is closed', async ({ page }) => {
  await page.getByRole('link', { name: 'Film', exact: true }).click();
  await expect(page.locator('dialog iframe')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(page.locator('dialog iframe')).toHaveCount(0);
});

for (const [name, width, height] of [['a computer', 1280, 800], ['a phone', 390, 844]] as const) test(`every link and button that can be seen on ${name} can be clicked`, async ({ page }) => {
  await page.setViewportSize({ width, height });
  const { covered, met } = await page.evaluate(async () => {
    document.documentElement.classList.add('live');          // the page as it moves, only without the sea behind it: that takes a graphics chip
    const { dive } = (await import(new URL('js/page.js', location.href).href)) as { dive: { rests: number[]; start(u: number): void } };
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms)), covered: string[] = [], met = new Set<string>();
    const shown = (el: Element | null): number => { if (!el) return 1; const s = getComputedStyle(el); return s.display === 'none' || s.visibility === 'hidden' ? 0 : +s.opacity * shown(el.parentElement); };
    await wait(300);
    for (const at of [...dive.rests]) {
      dive.start(at);
      await wait(500);                                       // what fades out has gone
      for (const el of document.querySelectorAll('a[href], button, input')) {
        const box = el.getBoundingClientRect(), x = box.x + box.width / 2, y = box.y + box.height / 2, words = (el.textContent || el.getAttribute('aria-label') || '').trim();
        if (!box.width || x < 0 || y < 0 || x > innerWidth || y > innerHeight || shown(el) < 0.5) continue;
        met.add(words);
        const top = document.elementFromPoint(x, y);
        if (!el.contains(top)) covered.push(`${words} at ${at}: under ${top?.outerHTML.slice(0, 60)}`);
      }
    }
    return { covered, met: [...met] };
  });
  expect(covered).toEqual([]);
  for (const words of ['Watch the film', 'Everything it sees, keeps and sends', 'Read the code', 'User guide', 'Privacy', 'Releases', 'Help']) expect(met).toContain(words);
});

/** These tests run without a graphics chip. The page notices, and doesn't even try to draw the sea, unless the browser says there is one. */
async function pretend(page: Page) {
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext as (this: HTMLCanvasElement, kind: string, how?: object) => unknown, all = WebGL2RenderingContext.prototype, ask = all.getParameter;
    Object.assign(HTMLCanvasElement.prototype, { getContext(this: HTMLCanvasElement, kind: string, how?: object) { return get.call(this, kind, { ...how, failIfMajorPerformanceCaveat: false }); } });
    Object.assign(all, { getParameter(this: WebGL2RenderingContext, what: number) { return what === 37446 || what === this.RENDERER ? 'A graphics chip' : (ask.call(this, what) as unknown); } });
  });
}

test('the sea draws, and the headline is there from the start', async ({ page }) => {
  test.slow();                                               // the processor draws it
  await pretend(page);
  await page.setViewportSize({ width: 480, height: 270 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Go deep.');
  await page.waitForFunction(() => document.querySelector('#sea.on') && document.documentElement.classList.contains('live'), null, { timeout: 60_000 });
});

const picture = (page: Page) => page.evaluate(() => [document.documentElement.className, getComputedStyle(document.querySelector('#top')!, '::before').backgroundImage.replace(/^.*\/|"?\)$/g, '')]);

test('a computer without a graphics chip gets finished pictures at once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.reload({ waitUntil: 'commit' });
  await page.waitForSelector('#top');
  expect(await picture(page)).toEqual(['js', 'top.webp']);
});

test('a computer that turns out too slow gets them after a try', async ({ page }) => {
  test.setTimeout(150_000);                                  // where the tests run on GitHub, a single picture of the sea takes seconds
  await pretend(page);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.reload({ waitUntil: 'commit' });
  await page.waitForFunction(() => document.documentElement.classList.contains('live'));
  await page.waitForFunction(() => !document.documentElement.classList.contains('live'), null, { timeout: 120_000 });
  expect(await picture(page)).toEqual(['js', 'top.webp']);
});
