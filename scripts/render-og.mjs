// Renders assets/brand/og.html into the share thumbnails: site/assets/og.png and assets/brand/social-preview.png.
// Run from the repo root:  node scripts/render-og.mjs
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

/* global document, console */

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { chromium } = createRequire(path.join(root, 'ui', 'package.json'))('@playwright/test');

const browser = await chromium.launch();
const shots = [
  // Open Graph / X card for the website, at 2x
  { w: 1200, h: 630, scale: 2, out: ['site', 'assets', 'og.png'] },
  // GitHub repository social preview (Settings -> Social preview): 1280x640, under 1 MB
  { w: 1280, h: 640, scale: 1, out: ['assets', 'brand', 'social-preview.png'] },
];
for (const s of shots) {
  const page = await browser.newPage({ viewport: { width: s.w, height: s.h }, deviceScaleFactor: s.scale });
  const url = pathToFileURL(path.join(root, 'assets', 'brand', 'og.html'));
  url.search = `?w=${s.w}&h=${s.h}`;
  await page.goto(url.href, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForSelector('body[data-ready="1"]');
  const out = path.join(root, ...s.out);
  await page.screenshot({ path: out });
  await page.close();
  console.log(`wrote ${out}`);
}
await browser.close();
