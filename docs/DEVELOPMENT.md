# Development

[Docs home](README.md) · [Releasing](RELEASE.md) · [Design decisions](adr)

## Setup

Windows 10 or 11, Rust (pinned in `rust-toolchain.toml`), Node 22 or newer, pnpm 11.

```powershell
cargo install just
just setup
```

`just` runs its recipes with `bash`, so install Git for Windows.

## Daily commands

| Command | What it does |
| --- | --- |
| `just dev` | Runs the real app, debug build |
| `just gallery` | Every component state in a browser, with a mock bridge |
| `just verify` | Format, lint, types, tests and visual checks. Run before each commit |
| `just e2e` | Panel flows against the mock bridge |
| `just e2e-app` | Drives the release build |
| `just showcase` | Retakes the screenshots in `docs/design/screenshots` |
| `just perf` | Idle memory and CPU against the budget |

The images in `docs/images` are copies of the visual baselines and showcase screenshots. Copy them again after a visual change.

## Code map

| Path | Job |
| --- | --- |
| `crates/foci-core` | Drift, sessions, classifier, reef, economy. No OS calls |
| `crates/foci-sense` | Watches the window in front |
| `crates/foci-shell` | Win32 helpers, edge push |
| `crates/foci-store` | SQLite storage |
| `crates/foci-ai` | Optional AI router |
| `apps/desktop/src-tauri` | Wires it together |
| `ui` | React interface for the glow, pill and panel |
| `config` | Tunables |

Conventions and rules that must hold are in [AGENTS.md](../AGENTS.md).
