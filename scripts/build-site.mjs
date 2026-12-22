// Builds the app's panel for the browser, with its sample data, into site/app/, where the website
// shows it (site/js/side.js). GitHub Actions does this before publishing (.github/workflows/pages.yml),
// so site/app/ is not in the repository. With --serve it then shows the website on this PC, at
// http://localhost:4173 (just site).
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), ui = path.join(root, 'ui');
const { build, preview } = await import(pathToFileURL(createRequire(path.join(ui, 'package.json')).resolve('vite')).href);

process.chdir(ui);
await build({
  root: ui,
  base: './',
  logLevel: 'warn',
  build: { outDir: path.join(root, 'site', 'app'), emptyOutDir: true, sourcemap: false, chunkSizeWarningLimit: 900, rollupOptions: { input: path.join(ui, 'panel.html') } },
});
console.log('wrote site/app/panel.html and its files');
if (process.argv.includes('--serve')) {
  const server = await preview({ root: ui, configFile: false, build: { outDir: path.join(root, 'site') }, preview: { port: 4173, strictPort: true } });
  server.printUrls();
}
