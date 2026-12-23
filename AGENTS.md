# AGENTS.md: foci

> The one file to work from. Change it in the same commit as what it describes, and keep it short: details belong next to the code.

A Windows-first Tauri 2 focus companion: a **glow** on the right screen edge shows drift, pushing the mouse against it reveals a glass **pill**, and that opens a **panel** (Home, Deep, Plan, Stats). The goal you type decides what counts as work. Every finished block hatches a creature in **The Deep**.
What it must feel like and never do: [PROMPT.md](PROMPT.md). Why it is built this way, cited in code as "ADR 0006": [docs/DECISIONS.md](docs/DECISIONS.md). Where it stands: [PROGRESS.md](PROGRESS.md).

## Map

| Path | What lives there |
|---|---|
| `crates/foci-core` | The pure domain. `engine` + `drift` (drift curves), `session` (blocks, breaks, overtime), `dive` (a session as depth), `classify` (is this window work?) on top of `goal`, `places` and `words`, `reef/` (the game: hatching, genes, life, chronicle, quests) |
| `crates/foci-sense` | Watches Windows behind `Sensor`: `windows` (front window, hooks), `address_bar` (browser site), `presence` + `signals` + `calls` (is somebody there?), `mock` |
| `crates/foci-shell` | Win32 helpers: `edge_push`, `win_input` (raw mouse), `win` (placement, quiet mode, capture), `ink` (brightness behind the glow), `chime` |
| `crates/foci-store` | SQLite: `migrations`, `kept` (the copy from before an update), `sessions`, `reef`, `chronicle`. Never edit a migration that shipped; add one |
| `crates/foci-ai` | OpenAI-compatible router (rate limit, breaker, fallthrough) with the `judge` and `ask` prompts; `quick` + `times`, the typed commands that need no AI |
| `apps/desktop/src-tauri` | The app. `runtime` is the single source of truth; `sessions`, `away`, `ledger`, `corrections`, `insights`, `views` and `deep*` are its parts; `commands*` is the IPC; `shell` the windows, `services` the threads, `ai_service` the AI worker |
| `ui/src` | `entries/` (one page per window: glow, pill, panel; gallery and morph for looking), `bridge/` (generated types, and the mock that runs everything in a browser), `design/` + `components/` (tokens, glass, glow, pill, primitives), `screens/` (the four tabs), `deep/` (tank renderer), `widgets/` (Settings, Ask, first run with its `tour/`) |
| `config/` | `focus.toml` (timings), `goals.toml` (what goals are about), `places.toml` (what places are), `reef.toml` (the game), `glow.json`, `model-routing.json` |
| `tests/` | `scenarios/*.yaml` (timelines for the engine), `goals/*.yaml` (goals with windows that are work or not) |
| `ui/tests` | `panel` and `onboarding` (flows on the mock), `screens` and `gallery` (pictures against `__baselines__/`), `showcase` (the docs' pictures), `app/` (the release build itself) |
| `tools/modelbench`, `bench/` | Benchmarks for the judge and Ask models |
| `site/`, `scripts/` | The website: `js/page` (words, the light, everything together), `js/dive` (scrolling, and how fast the dive goes), `js/story` (what each moment of it looks like) drawn by `js/world` + `life` + `shaders`, `js/pace` (how sharp, and how often), `js/goal` + `judge` (the goal rules again), `js/side` (pill and panel); and what builds and photographs it |

## Commands

Rust is pinned in `rust-toolchain.toml`; Node 22+, pnpm 11, `cargo install just`, then `just setup`. `just --list` shows all.

| | |
|---|---|
| `just verify` | Everything that must be green before a commit. Its parts don't depend on each other, so run them side by side |
| `just e2e` / `just e2e-app` | Panel flows in a browser / the release build driven through its own windows |
| `just perf` | Idle memory and CPU of the release build over 60 s, on throwaway data |
| `just dev` | The real app, debug build, with its data in `target/dev-data` |
| `just site` / `just site-pictures` | The website on this PC / its still pictures and share cards, after a change to how it looks |
| `just gallery` | Every component in every state, in a browser |
| `just bindings` | After changing a command or a type that crosses to the interface |
| `just visual-update` | After a change you meant to make; then open every changed picture |
| `just showcase` | Retakes `docs/images` |
| `just bench`, `just bench-ask` | Judge and Ask models (needs `NVIDIA_API_KEY` in `.env`) |
| `cargo run -q -p foci-core --example verdict -- "Learn Rust" "code \| main.rs" "chrome \| reddit.com \| r/funny"` | What foci makes of windows for a goal |
| `cargo test -p foci-core --test goals -- --nocapture` | How often it is right, with the misses |
| `FOCI_SCENARIO=<name> cargo test -p foci-core --test scenarios` | One engine timeline |
| `just sense-probe 45` | What the sensor sees, with timings |

**Looking at a screen.** Start `ui` from `.claude/launch.json` and open `/panel.html`, `/pill.html`, `/glow.html`, `/morph.html` or `/gallery.html`. The mock takes `?firstrun`, `?deep=new|mid|abyss`, `?sees=work|fits|about|beside|lure|new|call|private`, `?away=24` and `?hatch=1`; the glow and pill take `?ink=dark`. Drive it from the console with `window.__mock.api.<command>()` and `window.__mock.say({ kind, title, text })`.

**The app itself** reads `FOCI_DATA_DIR` (a throwaway store: use it for every experiment, or the build converts the data of whoever runs it), `FOCI_DEVTOOLS_PORT` (only together with it), `FOCI_LOG=debug`, and in debug builds `FOCI_DEV=1` (a player window) and `FOCI_ALLOW_CAPTURE=1` (screenshots may see foci).

**Website.** Plain files without a build step, except the panel in it, which is the app's own (`site/app/`, not in git, built when the site is published). Its goal rules are a port of `words`, `goal` and `classify` in `site/js/judge.js`: after a change to those or to `config/goals.toml` and `places.toml`, run `FOCI_WRITE=1 cargo test -p foci-core --test site`, then `node --test scripts/judge.test.mjs`, which compares the two. The light, its colours and the pill's springs in `site/js/foci.js` and `site/styles.css` follow `config/glow.json` and `design/`. Scrolling only says where to: `site/js/dive.js` plays the dive there at its own pace, the same for every wheel and finger, and stops where there are words (`data-rest` in `index.html`). `site/js/pace.js` draws every pixel the screen has, and less only while pictures really come late. `node --test scripts/dive.test.mjs scripts/pace.test.mjs` tries both on made-up hands and computers. Without WebGL2 or a graphics chip, where even the least takes too long, or with reduced motion, it shows one picture a section. A push to main that touches `site/`, `ui/src/` or `config/` publishes it.

## What must stay true

- `foci-core` has no OS, files, clock or chance; time and seeds are passed in. Drift stays in [0, 1], and waiting (`Neutral`) freezes it.
- Only time somebody was there counts, each minute on its own day, and a running session is always on disk.
- Nothing is captured in the background. Window titles are never stored. Private windows, and private kinds of places, are filed without a name. Private windows never reach the AI, and with "Keep it on this PC" (`local_only`) titles and sites never leave. When any of that changes, [docs/PRIVACY.md](docs/PRIVACY.md) changes with it.
- Native windows never move or resize to animate. No frame loop and no endless CSS animation, except the tank and a ready egg while the panel is on screen (ADR 0006). All windows share the same `BROWSER_ARGS` (tested).
- Pearls buy decoration only. Nothing in the game changes during focus.
- The judge and Ask prompts are the same in `foci-ai` and in `modelbench` (tested).
- Spacing, type, radii and colours come from `design/system.css`; icons from lucide. [docs/design/tokens.md](docs/design/tokens.md) lists them.
- The name as a logo is drawn, never typed: `Lockup` and `Word` in `Brand.tsx`, `assets/brand/logo.svg`, `#logo` and `#word` on the website. In a sentence "foci" is plain text.

## Conventions

- Files under 300 lines, 500 at most, one job each; tests of a big module in `<module>_tests.rs`.
- No `unwrap()` outside tests. A fallback logs once, at `info`. Numbers people may want to tune live in `config/`.
- The interface talks to Rust only through `ui/src/bridge` (`getBridge()`).
- Conventional Commits, one change each. Public repo: no names of people, paths of this PC or account ids.

## Things that cost time once

- specta turns `f32` and `f64` into `number | null`: read drift with `driftOf()`, mark finite fields `#[specta(type = Number)]`. It refuses `i64`.
- A window can be on screen before its page listens, and a page can ask before the state exists: `useSurface` reads `isVisible()`, first reads go through `retry()`.
- A React `key` that restarts an animation replaces the element; whatever drew on the old one must follow.
- `.glass` sets `position: relative`, so placed parts need `.pill.glass`, `.panel.glass`.
- Springs run on the browser's own clock, not on Playwright's frozen one: take pictures with `animations: 'disabled'`.
- A hidden browser pane draws only a few frames a second. Measure in a visible one.
- Vite refuses a second dev server for the same project; the tests pass `--bypass-lock`. Playwright's config has no `import.meta.dirname`.
- reqwest uses native-tls, because aws-lc-rs wants cmake and nasm on Windows.
- WebView2 ignores its environment variables on GitHub's runners, so the app adds the DevTools port to its own arguments.
- A hotkey may belong to another program; each is registered on its own, and a taken one is skipped.
- `/v1/models` at NIM lists models that then answer 404, and reasoning models return empty `content` under a small `max_tokens`.
