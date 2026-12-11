import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

export const CDP = 'http://127.0.0.1:9333';

async function waitForPages(n: number, ms: number, failed: () => string | null) {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    const f = failed();
    if (f) throw new Error(f);
    try {
      const pages = (await (await fetch(`${CDP}/json/list`)).json()) as { type: string }[];
      if (pages.filter((p) => p.type === 'page').length >= n) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('foci did not open its windows in time');
}

export default async function launch() {
  // Playwright runs from ui/ (import.meta is not available in its config transform).
  const exe = resolve(process.cwd(), '../target/release/foci.exe');
  if (!existsSync(exe)) throw new Error(`${exe} missing: run \`pnpm tauri build --no-bundle\` first`);
  const data = mkdtempSync(join(tmpdir(), 'foci-e2e-'));
  const child = spawn(exe, [], {
    env: { ...process.env, FOCI_DATA_DIR: data, WEBVIEW2_USER_DATA_FOLDER: join(data, 'webview'), WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '--remote-debugging-port=9333', FOCI_LOG: 'info' },
    stdio: 'ignore',
  });
  let failed: string | null = null;
  child.on('error', (e) => (failed = String(e)));
  child.on('exit', (code) => (failed ??= `foci exited early (code ${code})`));
  await waitForPages(3, 20_000, () => failed);
  return async () => {
    // Stop exactly the instance we started, with its WebView2 children, so no
    // orphan keeps the debugging port for the next run.
    if (child.pid) {
      try {
        execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
      } catch {
        /* already gone */
      }
    }
    await new Promise((r) => setTimeout(r, 1000));
    rmSync(data, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  };
}
