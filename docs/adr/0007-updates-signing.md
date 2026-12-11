# ADR 0007: Updates and code signing for 0.1

Status: accepted (2026-12-10)

## Context
PLAN.md Phase 5 lists an updater and signed builds. Tauri's updater needs a
signing keypair (private key held by the release owner) and an HTTPS endpoint
serving `latest.json`. Windows Authenticode needs a certificate. Neither exists
yet, and both are owner decisions (keys, hosting, cost).

## Decision
- 0.1 ships **unsigned NSIS and MSI** bundles and **no auto-updater**. The
  settings panel does not pretend to check for updates.
- The installer is per-user (`installMode: currentUser`): no admin prompt.
- WebView2 is fetched by the bootstrapper if missing.
- When the owner provides keys + an endpoint: add `tauri-plugin-updater`,
  `plugins.updater.pubkey` / `endpoints` in tauri.conf.json, and a "Check for
  updates" row in Settings. Steps are in docs/RELEASE.md.

## Consequences
SmartScreen will warn on first run of an unsigned installer ("More info → Run
anyway"). This is documented in RELEASE.md and listed under Needs human.
