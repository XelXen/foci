/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';

// One HTML entry per native window, plus dev tooling (dev player, gallery).
const entries = ['glow', 'pill', 'panel', 'dev', 'gallery'];

export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  server: { port: 1420, strictPort: true },
  build: {
    target: 'es2022',
    rollupOptions: {
      input: Object.fromEntries(entries.map((e) => [e, resolve(import.meta.dirname, `${e}.html`)])),
    },
  },
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
});
