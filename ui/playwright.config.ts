import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'tests',
  testIgnore: 'app/**',
  snapshotPathTemplate: '{testDir}/__baselines__/{arg}{ext}',
  // Every test opens a page of its own, so they need not wait for each other.
  fullyParallel: true,
  expect: { toHaveScreenshot: { maxDiffPixelRatio: 0.001, animations: 'disabled' } },
  use: { ...devices['Desktop Chrome'], baseURL: 'http://localhost:4174', deviceScaleFactor: 1, reducedMotion: 'reduce' },
  webServer: {
    // Its own port, so it may run beside `just dev`.
    command: 'pnpm exec vite --port 4174 --strictPort --bypass-lock',
    url: 'http://localhost:4174/gallery.html',
    reuseExistingServer: !process.env.CI,
  },
});
