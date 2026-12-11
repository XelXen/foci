/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';

// One HTML entry per native window. Dev tooling (dev player, gallery, spike)
// is served by `vite` but left out of production builds.
const app = ['glow', 'pill', 'panel'];
const tooling = ['dev', 'gallery', 'spike', 'morph'];

export default defineConfig(({ mode }) => {
  const entries =
    mode === 'production' && !process.env.FOCI_BUILD_TOOLING ? app : [...app, ...tooling];
  return {
    plugins: [react()],
    clearScreen: false,
    server: { port: 1420, strictPort: true },
    build: {
      target: 'es2022',
      rollupOptions: {
        input: Object.fromEntries(
          entries.map((e) => [e, resolve(import.meta.dirname, `${e}.html`)]),
        ),
      },
    },
    test: { environment: 'node', include: ['src/**/*.test.ts'] },
  };
});
