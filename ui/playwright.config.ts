import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'tests',
  testIgnore: 'app/**',
  snapshotPathTemplate: '{testDir}/__baselines__/{arg}{ext}',
  expect: { toHaveScreenshot: { maxDiffPixelRatio: 0.001, animations: 'disabled' } },
  use: { ...devices['Desktop Chrome'], baseURL: 'http://localhost:4173', deviceScaleFactor: 1, reducedMotion: 'reduce' },
  webServer: {
    command: 'pnpm exec vite --port 4173 --strictPort',
    url: 'http://localhost:4173/gallery.html',
    reuseExistingServer: !process.env.CI,
  },
});
