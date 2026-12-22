import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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

/** This run's throwaway data folder. The tests run in another process: they get it by env. */
const dataDir = () => process.env.FOCI_E2E_DATA ?? '';
const pidFile = () => join(dataDir(), 'e2e.pid');

/** Start the release build on this run's data and wait for its windows. */
export async function start() {
  // Playwright runs from ui/ (import.meta is not available in its config transform).
  const exe = resolve(process.cwd(), '../target/release/foci.exe');
  if (!existsSync(exe)) throw new Error(`${exe} missing: run \`pnpm tauri build --no-bundle\` first`);
  const data = dataDir();
  const child = spawn(exe, [], {
    env: { ...process.env, FOCI_DATA_DIR: data, WEBVIEW2_USER_DATA_FOLDER: join(data, 'webview'), FOCI_DEVTOOLS_PORT: '9333', FOCI_LOG: 'info' },
    stdio: 'ignore',
  });
  child.unref();
  if (child.pid) writeFileSync(pidFile(), String(child.pid));
  let failed: string | null = null;
  child.on('error', (e) => (failed = String(e)));
  child.on('exit', (code) => (failed ??= `foci exited early (code ${code})`));
  // A fresh CI runner creates its WebView2 environment cold: give it longer.
  await waitForPages(3, process.env.CI ? 90_000 : 20_000, () => failed, data);
}

/** Kill exactly the instance `start` started, with its WebView2 children, so that no
 *  orphan keeps the debugging port. foci gets no chance to save: like a power cut. */
export async function kill() {
  try {
    execFileSync('taskkill', ['/PID', readFileSync(pidFile(), 'utf8'), '/T', '/F'], { stdio: 'ignore' });
  } catch {
    /* already gone */
  }
  await new Promise((r) => setTimeout(r, 1000));
}

export default async function launch() {
  process.env.FOCI_E2E_DATA = mkdtempSync(join(tmpdir(), 'foci-e2e-'));
  await start();
  return async () => {
    await kill();
    rmSync(dataDir(), { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  };
}
