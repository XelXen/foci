// Bundles the app's tank renderer (ui/src/deep) and reef catalog into site/deep.js,
// a plain script that sets window.FociDeep, for the website and the share thumbnail.
// Run from the repo root after changing ui/src/deep or config/reef.toml:
//   node scripts/build-site.mjs   (then node scripts/render-og.mjs for the thumbnail)
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

/* global console */

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const vitePath = createRequire(path.join(root, 'ui', 'package.json')).resolve('vite');
const { build } = await import(pathToFileURL(vitePath).href);

await build({
  configFile: false,
  root,
  logLevel: 'warn',
  publicDir: false,
  build: {
    outDir: path.join(root, 'site'),
    emptyOutDir: false,
    copyPublicDir: false,
    minify: true,
    target: 'es2020',
    lib: { entry: path.join(root, 'scripts', 'site-deep.ts'), name: 'FociDeep', formats: ['iife'], fileName: () => 'deep.js' },
  },
});

const out = path.join(root, 'site', 'deep.js');
const banner = '/* foci · The Deep, bundled from ui/src/deep and config/reef.toml by scripts/build-site.mjs. Do not edit by hand. */\n';
await writeFile(out, banner + (await readFile(out, 'utf8')));
console.log(`wrote ${out}`);
