# Releasing foci (Windows)

## Build
```powershell
just setup        # once per machine
just verify       # must be green
just e2e          # panel flows (mock bridge)
just e2e-app      # the real release exe over WebView2 DevTools (build first)
pnpm tauri build  # = just build
just perf         # idle budget on the release exe (≤ 180 MB, ≤ 2% of a core)
```
Artifacts (unsigned, see ADR 0007). The binary is `foci.exe` (`mainBinaryName`); the bindings exporter is feature-gated out of the bundle:
- `target/release/bundle/nsis/foci_<ver>_x64-setup.exe` (per-user, no admin)
- `target/release/bundle/msi/foci_<ver>_x64_en-US.msi`

## Release checklist
- [x] `just verify` green (2026-12-21, v0.4.0, local Windows 11)
- [x] `just e2e` green (13 flows)
- [x] `just perf` within budget on the release build (128–129 MB, 0.62–0.86% CPU over 60 s; ADR 0006)
- [x] `just e2e-app` green on the release exe (5 tests: first run, reveal/retract with glow handoff, panel flow, pin, Ask, parking, the Deep and tasks from the real store)
- [x] NSIS + MSI build (3.06 MiB / 4.04 MiB, 0.4.0)
- [x] Works with AI off (default); AI via NIM / local / custom with key in Windows Credential Manager
- [x] Export JSON and delete-all in Settings
- [x] CI green on GitHub (XelXen/foci, all jobs incl. real-app E2E on the runner)
- [ ] Windows 10 22H2 smoke test (only Windows 11 tested)
- [x] NSIS install/uninstall (silent, scratch dir): installs `foci.exe` + Start-menu shortcut, uninstall removes both and keeps user data
- [ ] MSI install test (per-machine, needs admin)
- [ ] Precision-touchpad check of the edge push
- [ ] Code signing (Authenticode) and updater keys (ADR 0007)
- [ ] Taste review of glow, pill, panel and The Deep on real hardware

## Publishing (GitHub Actions)
- `ci.yml` runs on every push and PR: `just verify` + `just e2e` on Windows; a release build with both installers and the real-app E2E (installers uploaded as artifacts); and core tests on Linux and macOS.
- `release.yml` runs on a `v*` tag. It checks that the tag matches the app version, runs verify, the release build and the real-app E2E, then publishes a GitHub Release with the NSIS + MSI installers and `SHA256SUMS.txt`. Notes come from `docs/release-notes/<tag>.md`.
```powershell
git tag -a vX.Y.Z -m "foci vX.Y.Z"; git push origin vX.Y.Z
# if GPG pinentry blocks: git -c tag.gpgsign=false tag -a ...
```

## Version bump
Update `version` in `Cargo.toml` (workspace) and `apps/desktop/src-tauri/tauri.conf.json`, run `cargo update -w` so `Cargo.lock` follows, and write `docs/release-notes/vX.Y.Z.md`. `release.yml` refuses a tag that does not match the app version.

## Adding the updater later
1. `pnpm tauri signer generate -w ~/.tauri/foci.key` (keep the private key out of the repo).
2. Add `tauri-plugin-updater` and set `plugins.updater.pubkey` + `endpoints` in tauri.conf.json.
3. Build with `TAURI_SIGNING_PRIVATE_KEY` set; upload the bundle + `.sig` + `latest.json`.
