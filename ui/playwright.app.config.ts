// Real-app E2E: drives the release exe's own webviews over the WebView2
// DevTools protocol (no driver download). Data goes to a temp folder, never
// the user's. Run with `just e2e-app` after `pnpm tauri build --no-bundle`.
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/app',
  globalSetup: './tests/app/launch.ts',
  workers: 1,
  timeout: 60_000,
  use: { trace: 'retain-on-failure' },
});
