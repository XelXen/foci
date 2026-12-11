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

# Regenerate IPC bindings and fail if the committed file was stale.
bindings:
    cargo run -q -p foci-desktop --bin export_bindings -- ui/src/bridge/bindings.ts

bindings-check: bindings
    git diff --exit-code -- ui/src/bridge/bindings.ts

ts-check:
    pnpm exec eslint .
    pnpm --filter @foci/ui typecheck
    pnpm --filter @foci/modelbench typecheck

test:
    cargo test --workspace --locked
    pnpm --filter @foci/ui test
    pnpm --filter @foci/modelbench test

# Playwright visual regression against the gallery (mock bridge, Chromium).
visual:
    pnpm --filter @foci/ui visual

# Only after reviewing every changed PNG by eye (see AGENTS.md).
visual-update:
    pnpm --filter @foci/ui visual:update

gallery:
    pnpm --filter @foci/ui dev --open /gallery.html

# Real app with the dev player window (debug build).
dev:
    pnpm tauri dev

# Spike 3 probe: prints sensed events + latency for N seconds (Windows).
sense-probe secs="30":
    cargo run -q -p foci-sense --release --example sense_probe -- {{secs}}

# NIM smoke: list models, a few judge calls, TTFT. Needs NVIDIA_API_KEY in .env.
nim-smoke *models:
    pnpm --filter @foci/modelbench exec tsx src/cli.ts smoke {{models}}

bench:
    @echo "modelbench full run lands in Phase 3 (PLAN.md §1.13); use 'just nim-smoke' for now" && exit 1

e2e:
    @echo "E2E (tauri-driver) lands in Phase 2" && exit 1

perf:
    @echo "perf harness lands with the Phase 1 gate" && exit 1

build:
    pnpm tauri build
