# Performance results — 001-multilingual-learning-core (T122)

Measured with `npm run build && npm run eval:perf` against the plan's performance goals.

**Machine**: Intel Core i5-10310U (4 cores / 8 threads), 15 GB RAM, Linux · **Date**: 2026-12-24

| Goal (plan) | Result | Status |
|---|---|---|
| App ready < 10 s after launch | 2.5 s (fresh data folder, no models) | ✅ |
| Answer feedback < 2 s for 95% (SC-003) | p95 33 ms, max 44 ms (48 answers) | ✅ |
| Explanation starts < 2 s, completes < 10 s for 95% | not measured yet: needs the Qwen3 model (2.5 GB) | ⏳ |
| Speech recognition of a ≤ 10 s answer < 3 s | not measured yet: needs the Whisper small model (488 MB) | ⏳ |
| App ready < 10 s with models installed | not measured yet (the explanation model loads on first use, not at start) | ⏳ |

To finish: download both models on the Setup screen, then run
`npm run eval:perf -- --models ~/.config/@langapp/desktop/models` (development data folder) and
`npm run eval:explanations` (SC-003 timings for 50 explanations), and fill in the open rows.
