// Photographs the website for the places where it cannot move: one still picture a section (wide and
// upright, small and large) for reduced motion, old browsers and computers that can't draw the sea, the
// panel, and the pictures shown with a link.
// Run it from the repo root after a change to the look of the page, and commit what it writes:
//   node scripts/build-site.mjs && node scripts/site-pictures.mjs [stills] [panel] [cards]
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), site = path.join(root, 'site');
const { chromium } = createRequire(path.join(root, 'ui', 'package.json'))('@playwright/test');
const only = process.argv.slice(2), wants = (what) => !only.length || only.includes(what);

const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', webp: 'image/webp', woff2: 'font/woff2' };
const server = createServer(async (q, a) => {
  const { pathname } = new URL(q.url, 'http://x'), file = path.join(site, pathname.endsWith('/') ? `${pathname}index.html` : pathname);
  try { const b = await readFile(file); a.writeHead(200, { 'content-type': TYPES[path.extname(file).slice(1)] ?? 'application/octet-stream' }); a.end(b); } catch { a.writeHead(404); a.end(); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const home = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch({ channel: 'chromium', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'] });

/** PNG in, a smaller kind out, and only `width` pixels wide if that's given. */
async function save(png, to, type, quality, width = 0) {
  const page = await browser.newPage();
  const url = await page.evaluate(async ([b64, t, q, w]) => {
    const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob()), k = w ? w / img.width : 1;
    const c = Object.assign(document.createElement('canvas'), { width: Math.round(img.width * k), height: Math.round(img.height * k) }), x = c.getContext('2d');
    x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, c.width, c.height); return c.toDataURL(t, q);
  }, [png.toString('base64'), type, quality, width]);
  await page.close();
  const bytes = Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');
  await mkdir(path.dirname(to), { recursive: true }); await writeFile(to, bytes);
  console.log(`${path.relative(root, to)}  ${(bytes.length / 1024).toFixed(0)} KB`);
}
async function open(width, height, scale, css) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale });
  await page.addInitScript(() => { Math.random = () => 0.1; });        // always the same animal at the end: the puffer
  await page.goto(home);
  await page.evaluate(async () => { (await import('/js/pace.js')).Pace.prototype.use = () => [1, 60, 4]; });                              // as sharp as it gets, however long it takes
  await page.waitForSelector('#sea.on', { timeout: 30000 }); await page.addStyleTag({ content: css }); await page.waitForTimeout(2600);
  return page;
}
const to = (page, u) => page.evaluate(async (x) => (await import('/js/page.js')).dive.start(x), u);

//                 section, how far in, how long the sea needs until it looks like that
const STILLS = [['top', 0, 500], ['leave', 1.48, 2500], ['drift', 2.5, 3500], ['goal', 3.48, 2500], ['hatch', 4.74, 8000], ['app', 5.2, 2500], ['never', 6.45, 3000], ['end', 8, 6500]];
async function stills(name, width, height, scale, small) {
  const page = await open(width, height, scale, 'main, .bar, .depth, .edge { visibility: hidden !important; } .windows, .side { display: none !important; }');
  for (const [id, u, wait] of STILLS) {
    await to(page, u); await page.waitForTimeout(wait);
    const png = await page.screenshot(), at = (size) => path.join(site, 'stills', `${id}${name}${size}.webp`);
    await save(png, at(''), 'image/webp', 0.74, small); await save(png, at('-large'), 'image/webp', 0.74);
  }
  await page.close();
}
async function panel() {
  const page = await browser.newPage({ viewport: { width: 440, height: 900 }, deviceScaleFactor: 2 });
  await page.goto(`${home}app/panel.html?deep=mid`); await page.waitForSelector('[role=tab]'); await page.waitForTimeout(1200);
  await save(await page.screenshot({ omitBackground: true, clip: { x: 8, y: 8, width: 424, height: 884 } }), path.join(site, 'assets', 'panel.webp'), 'image/webp', 0.86);
  await page.close();
}
/** The picture that is shown with a link: the first view, with fewer and larger words. */
async function card(width, height, out) {
  const page = await open(width, height, 1, `
    .bar nav, .side, .depth, .beat--edge, .beat--hero .acts, .beat--hero .fine { display: none !important; }
    .bar { padding: ${height * 0.075}px 0 0 ${width * 0.06}px !important; } .bar svg { height: ${height * 0.062}px !important; }
    .live .beat--hero { left: ${width * 0.06}px !important; bottom: ${height * 0.115}px !important; width: 46vw !important; }
    .beat--hero .say { font-size: ${width * 0.112}px !important; }
    .live .beat--hero p { font-size: ${width * 0.0265}px !important; line-height: 1.3 !important; max-width: none !important; color: var(--ink) !important; }`);
  await page.evaluate(() => { document.querySelector('.beat--hero p').innerHTML = 'A calm focus light for the edge<br>of your Windows screen.'; });
  await page.waitForTimeout(800);
  await save(await page.screenshot(), out, 'image/jpeg', 0.88);
  await page.close();
}

const jobs = [];
if (wants('stills')) jobs.push(stills('', 1600, 1000, 1.6, 1600), stills('-tall', 390, 844, 3, 780));
if (wants('panel')) jobs.push(panel());
await Promise.all(jobs);
if (wants('cards')) { await card(1600, 900, path.join(site, 'assets', 'og.jpg')); await card(1280, 640, path.join(root, 'assets', 'brand', 'social-preview.jpg')); }
await browser.close(); server.close();
