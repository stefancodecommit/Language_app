# Performance results — 002-course-chapters (T085)

Measured with `npm run build && npm run eval:perf` on the built (not packaged) app with a fresh data
folder and the ten A1 chapters. Chapter times run from the click until the content is visible, for
every chapter once, without a warm-up.

**Machine**: Intel Core i5-10310U (4 cores / 8 threads), 15 GB RAM, Linux · **Date**: 2026-12-26

| Goal | Result | Status |
|---|---|---|
| Open a chapter with its explanation < 2 s (SC-006) | slowest 138 ms | ✅ |
| Open the words < 2 s | slowest 144 ms | ✅ |
| Open the text < 2 s | slowest 81 ms | ✅ |
| Start the exercises < 2 s | slowest 118 ms | ✅ |
| Answer feedback < 2 s for 95% (plan; 001 SC-003) | p95 15 ms, max 18 ms (48 answers) | ✅ |
| App ready < 10 s after launch (001 plan) | 1.6 s, including the first content import | ✅ |

**Content import** (all levels: 10 chapters, 500 exercises, 962 audio files checked for A1): 227 ms on
the first start, 47 ms when nothing changed.

That these parts also work without internet is covered by `e2e/offline.spec.ts`. The explanation and
speech timings with real models are still open in the
[001 results](../001-multilingual-learning-core/perf-results.md).
