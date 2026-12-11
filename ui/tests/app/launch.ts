import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

export const CDP = 'http://127.0.0.1:9333';

/** The app's own log (FOCI_DATA_DIR/logs/foci.log), so a failed start explains itself. */
function logTail(data: string, lines = 40): string {
  try {
    return readFileSync(join(data, 'logs', 'foci.log'), 'utf8').trimEnd().split('\n').slice(-lines).join('\n');
  } catch {
    return '(no foci.log written)';
  }
}

async function waitForPages(n: number, ms: number, failed: () => string | null, data: string) {
  const until = Date.now() + ms;
  let seen = 'debugging port never answered';
  while (Date.now() < until) {
    const f = failed();
    if (f) throw new Error(`${f}\n--- foci.log ---\n${logTail(data)}`);
    try {
      const pages = (await (await fetch(`${CDP}/json/list`)).json()) as { type: string; url: string }[];
      const open = pages.filter((p) => p.type === 'page');
      seen = `${open.length}/${n} windows: ${open.map((p) => p.url.split('/').pop()).join(', ') || 'none'}`;
      if (open.length >= n) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`foci did not open its windows within ${ms / 1000} s (${seen})\n--- foci.log ---\n${logTail(data)}`);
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
  // A fresh CI runner creates its WebView2 environment cold: give it longer.
  await waitForPages(3, process.env.CI ? 90_000 : 20_000, () => failed, data);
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
