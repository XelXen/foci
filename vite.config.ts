import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// envDir:false keeps the repo's .env (benchmark API key) out of the frontend bundle.
// Only compile-time constants live in the renderer; secrets stay in the Rust core.
export default defineConfig({
  plugins: [react()],
  envDir: false,
  clearScreen: false,
  server: { port: 5183, strictPort: true, host: "127.0.0.1" },
  build: { target: "chrome105", sourcemap: false },
  test: {
    // The benchmark harness uses node:test; keep it out of the vitest run.
    include: ["src/**/*.test.{ts,tsx}"],
  },
});
