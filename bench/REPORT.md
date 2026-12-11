# modelbench: judge

Run 2026-12-11T03:23:10.034Z over `bench/fixtures/judge.jsonl` (30 cases). Accuracy counts a reply as right when its label is in the case's accepted set; validity is strict JSON per `parseVerdict`. Latency is the request's own time (network + generation), excluding rate-limiter queueing.

| Model | Accuracy | Valid JSON | p50 ms | p95 ms | Errors |
|---|---|---|---|---|---|
| poolside/laguna-xs-2.1 | 97% | 100% | 256 | 648 | 0 |
| nvidia/nemotron-3.5-bolt-e4b | 90% | 100% | 343 | 655 | 0 |

Routing (`config/model-routing.json`) takes the most accurate models whose p95 fits the judge budget (2 s), fastest first among ties.
