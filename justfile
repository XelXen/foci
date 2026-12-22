# foci: the only entry point for commands. `just --list` to see them all.
set shell := ["bash", "-euo", "pipefail", "-c"]
set windows-shell := ["bash", "-euo", "pipefail", "-c"]
set dotenv-load := false

default:
    @just --list

# Install JS deps and Playwright's Chromium.
setup:
    pnpm install
    pnpm --filter @foci/ui exec playwright install chromium

# Everything that must be green before a commit.
verify: rust-check bindings-check ts-check test visual
    @echo "verify: green"

verify-full: verify e2e perf

rust-check:
    cargo fmt --all -- --check
    cargo clippy --workspace --all-targets --locked -- -D warnings

# Regenerate IPC bindings into ui/src/bridge/bindings.ts.
bindings:
    cargo run -q -p foci-desktop --features bindings --bin export_bindings -- ui/src/bridge/bindings.ts

# Fail if bindings.ts doesn't match what the Rust types generate (stale file).
bindings-check:
    #!/usr/bin/env bash
    set -euo pipefail
    tmp="$(mktemp -d)"
    cargo run -q -p foci-desktop --features bindings --bin export_bindings -- "$tmp/bindings.ts"
    diff -u ui/src/bridge/bindings.ts "$tmp/bindings.ts" || { echo "bindings.ts is stale: run 'just bindings'"; exit 1; }

ts-check:
    pnpm exec eslint .
    pnpm --filter @foci/ui typecheck
    pnpm --filter @foci/modelbench typecheck

test:
    cargo test --workspace --locked
    pnpm --filter @foci/ui test
    pnpm --filter @foci/modelbench test
    node --test scripts/judge.test.mjs

# Playwright visual regression against the gallery (mock bridge, Chromium).
visual:
    pnpm --filter @foci/ui visual

# Only after reviewing every changed PNG by eye (see AGENTS.md).
visual-update:
    pnpm --filter @foci/ui visual:update

gallery:
    pnpm --filter @foci/ui dev --open /gallery.html

# Real app with the dev player window (debug build), on data of its own: never on yours.
dev:
    FOCI_DATA_DIR="{{justfile_directory()}}/target/dev-data" WEBVIEW2_USER_DATA_FOLDER="{{justfile_directory()}}/target/dev-data/webview" pnpm tauri dev

# What the sensor sees for N seconds, with timings (Windows).
sense-probe secs="30":
    cargo run -q -p foci-sense --release --example sense_probe -- {{secs}}

# NIM smoke: list models, a few judge calls, TTFT. Needs NVIDIA_API_KEY in .env.
nim-smoke *models:
    pnpm --filter @foci/modelbench exec tsx src/cli.ts smoke {{models}}

# Full judge benchmark over bench/fixtures (needs NVIDIA_API_KEY in .env); writes bench/REPORT.md.
bench *models:
    pnpm --filter @foci/modelbench exec tsx src/cli.ts judge {{models}}

# Real-app E2E: drives the release exe over WebView2 DevTools (temp data dir)
e2e-app:
    pnpm tauri build --no-bundle
    pnpm --filter @foci/ui exec playwright test -c playwright.app.config.ts

# Ask tool-call suite (bench/fixtures/ask.jsonl) -> bench/REPORT-ask.md
bench-ask *models:
    pnpm --filter @foci/modelbench exec tsx src/cli.ts ask {{models}}

# The pictures of the README and the user guide (mock data), into docs/images.
showcase:
    SHOWCASE=1 pnpm --filter @foci/ui exec playwright test tests/showcase.spec.ts

# Panel flows and the website end to end against the mock bridge (Playwright).
e2e:
    pnpm --filter @foci/ui exec playwright test tests/panel.spec.ts tests/onboarding.spec.ts tests/site.spec.ts

# The website on this PC, at http://localhost:4173, with the app's panel in it.
site:
    node scripts/build-site.mjs
    pnpm --filter @foci/ui exec vite preview --outDir ../site --port 4173 --strictPort

# The website's still pictures and share cards, photographed from the page. Needs a graphics card.
site-pictures:
    node scripts/build-site.mjs
    node scripts/site-pictures.mjs

# Idle RAM/CPU of the release build against the budget, on throwaway data (build first).
perf *args:
    pwsh -NoProfile -File scripts/perf.ps1 {{args}}

build:
    pnpm tauri build
