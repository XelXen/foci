# Development

[Docs home](README.md) · [Releasing](RELEASE.md) · [Decisions](DECISIONS.md)

## Setup

Windows 10 or 11, Rust (pinned in `rust-toolchain.toml`), Node 22 or newer, pnpm 11. `just` runs its recipes with `bash`, so install Git for Windows.

```powershell
cargo install just
just setup
just dev
```

`just dev` runs the real app from a debug build, with its data in `target/dev-data`. If you start a build yourself, set `FOCI_DATA_DIR` to an empty folder first: a new build converts your own history, and the foci you have installed may not open it any more. `just gallery` shows every component in a browser with sample data, and needs no Rust.

## Before a commit

```powershell
just verify
```

It runs formatting, lints, types, every test and the visual checks, and must be green. After a change you can see, `just visual-update` retakes the reference pictures: open each one that changed before you commit it. `just showcase` retakes the pictures in these docs.

## Teaching foci what is work

Most wrong guesses are fixed in two files, without touching code:

- `config/goals.toml` knows what goals are about: the words that name a kind of work, and the vocabulary of a subject.
- `config/places.toml` knows what apps and sites are.

See what foci makes of a window, and then add the case to `tests/goals/`:

```powershell
cargo run -q -p foci-core --example verdict -- "Learn Rust" "code | main.rs" "chrome | youtube.com | Rust lifetimes explained"
cargo test -p foci-core --test goals -- --nocapture
```

The second command prints how many of the everyday cases it gets right, and which it misses.

## Finding your way

[AGENTS.md](../AGENTS.md) has the code map, all commands, how to look at a single screen, the rules that must hold, and things that cost time once. It is written for coding agents and serves people just as well.
