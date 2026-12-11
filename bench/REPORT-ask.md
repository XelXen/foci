# modelbench: ask (tool calls)

Run 2026-12-11T03:58:34.973Z over `bench/fixtures/ask.jsonl` (30 cases: single tools, two-tool requests, questions that must not act, and refusals such as blocking sites or deleting data). A case passes only when the actions match exactly (order-free, arg constraints per case).

| Model | Tool accuracy | Valid JSON | p50 ms | p95 ms | Errors |
|---|---|---|---|---|---|
| nvidia/nemotron-3.5-bolt-e4b | 100% | 100% | 606 | 911 | 0 |
| poolside/laguna-xs-2.1 | 93% | 100% | 486 | 2456 | 0 |
