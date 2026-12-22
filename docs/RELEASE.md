# Releasing foci (Windows)

[Docs home](README.md) · [Development](DEVELOPMENT.md)

## 1. Set the version

Update `version` in `Cargo.toml` (workspace) and `apps/desktop/src-tauri/tauri.conf.json`, run `cargo update -w` so that `Cargo.lock` follows, and write `docs/release-notes/vX.Y.Z.md`. The release workflow refuses a tag that does not match the app's version.

## 2. Check it

```powershell
just verify
just e2e
just e2e-app
pnpm tauri build
just perf
```

`just e2e-app` drives the release build through its own windows, and `just perf` measures it idle (budget: 180 MB, 2% of one core). The last results are in [PROGRESS.md](../PROGRESS.md).

If the database changed format, also try the way back: update data the last release wrote, then start that release on the copy foci kept (`foci-data.v<n>.db`, renamed to `foci-data.db`). `FOCI_DATA_DIR` keeps your own data out of it.

The build writes two unsigned installers ([decision 0007](DECISIONS.md#0007-unsigned-and-no-updater)):

- `target/release/bundle/nsis/foci_<version>_x64-setup.exe`, per user, no admin prompt
- `target/release/bundle/msi/foci_<version>_x64_en-US.msi`, per machine

## 3. Publish it

```powershell
git tag -a vX.Y.Z -m "foci vX.Y.Z"
```

```powershell
git push origin vX.Y.Z
```

`release.yml` builds, tests and publishes a GitHub release with both installers and `SHA256SUMS.txt`. `ci.yml` runs the same checks on every push and pull request, and the core's tests on Linux and macOS.

## Never tried so far

- Windows 10 22H2
- Installing the MSI
- The edge push on a precision touchpad
- Signing, and updates

## Adding the updater later

1. `pnpm tauri signer generate -w ~/.tauri/foci.key`, and keep the private key out of the repository.
2. Add `tauri-plugin-updater` and set `plugins.updater.pubkey` and `endpoints` in `tauri.conf.json`.
3. Build with `TAURI_SIGNING_PRIVATE_KEY` set, and upload the bundle, its `.sig` and `latest.json`.
