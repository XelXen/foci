# NVIDIA NIM benchmark — how to run

The harness measures candidate NVIDIA NIM models on foci's real usage shapes: intent parsing, tool routing, concise grounded answers, vision Q&A, and safety under prompt injection. It produces raw per-call data; no single hidden average decides a winner.

## Prerequisites

- Node 24+ (uses native TypeScript type stripping and global `fetch`).
- `NVIDIA_API_KEY` in the project root `.env` (gitignored) or the environment.

The harness never prints, logs, or writes the key, and redacts anything that looks like `nvapi-…` from error text.

## Commands

```bash
# Which shortlist models actually exist on the catalog right now
node scripts/bench-nim.ts --check-models

# Fast sanity run: 5 cases, 1 warm-up + 3 measured reps, all shortlist models
node scripts/bench-nim.ts --mode=smoke --reps=3 --warmups=1

# Full protocol: 2 warm-ups + 5 measured reps over every case
node scripts/bench-nim.ts --mode=full

# Narrow a run
node scripts/bench-nim.ts --cases=A,B --models=nvidia/nemotron-3.5-bolt-e4b --reps=5

# Vision cases only (uses the locally rendered synthetic screenshot)
node scripts/bench-nim.ts --cases=D --reps=3

# Offline harness tests, no network
node --test scripts/bench-nim.test.ts
```

Flags: `--models=`, `--cases=` (suite letters `A`–`F` or case ids `A1`, `B2`, …), `--reps`, `--warmups`, `--mode=full|smoke`, `--out=<dir>` (default `docs/benchmarks`), `--seed`, `--max-tokens`, `--timeout` (ms per attempt), `--no-stream`, `--skip-vision`, `--check-models`, `--concurrency` (reserved; runs are sequential).

## What gets measured

- **TTFT** from request start to the first streamed delta (reasoning deltas count as a token; the first visible content delta is recorded separately in `ttft_content_ms`).
- **Total wall latency** for the surviving attempt.
- **Tokens/sec** from provider `usage` when returned, otherwise estimated from characters and flagged `tokens_estimated=true`.
- **Reliability:** success/error/timeout/429 rates, retry counts, malformed-stream counts.
- **Deterministic quality checks** per case: JSON schema + gold values, tool name and argument subset, refusal-without-tool, abstention on unanswerable vision questions, word caps for conciseness, and leak checks for injection cases. Each check is tagged with a PLAN §7.5 dimension.

Latencies only aggregate over successful measured reps. Warm-ups are recorded but excluded from summaries.

## Outputs

Per run, in the output directory:

- `results-<timestamp>.json` — machine metadata, catalog availability, summaries, every rep.
- `results-<timestamp>.csv` — one row per call.
- `scorecard-<timestamp>.md` — latency/reliability table plus per-dimension pass rates and per-case failures.
- `progress-<timestamp>.jsonl` — appended per rep, so an interrupted long run is not lost.

## Reading results honestly

- Free NIM endpoints are for prototyping and evaluation only; see PLAN §7.7. Do not present these numbers as production licensing clearance.
- Free endpoints can be rate limited or replaced. `--check-models` output is the source of truth for availability on the day of the run.
- Deterministic checks reward format compliance, not prose quality. Subjective quality needs a blind human review sample.
- Do not compare models across different `max_tokens`, prompts, or rep counts.
