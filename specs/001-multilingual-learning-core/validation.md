# Validation — 001-multilingual-learning-core

## Manual run of quickstart.md V1–V14 (T127)

Run each scenario from [quickstart.md](./quickstart.md) by hand on the installed app (AppImage or
.deb from `npm run package:linux`) with real models, and note the result. V12 also needs a screen
reader (Orca) and 200% zoom.

| # | Scenario | Automated test | Manual result | Notes |
|---|---|---|---|---|
| V1–V4 | Practice session, feedback, summary | `e2e/us1-practice.spec.ts` | | |
| V5–V6 | Placement test, resume | `e2e/us2-placement.spec.ts` | | |
| V7–V8 | Explanations, explanations off | `e2e/us3-explanations.spec.ts` | | real model: |
| V9–V10 | Review on later days, export, delete | `e2e/us4-progress.spec.ts` | | |
| V11 | Offline | `e2e/offline.spec.ts` | | network cable out / Wi-Fi off |
| V12 | Keyboard, screen reader, 200% zoom | `e2e/a11y.spec.ts` | | Orca: |
| V13 | Broken content file | `e2e/content-errors.spec.ts` | | |
| V14 | First run within 2 minutes | `e2e/first-run.spec.ts` | | real download: |

## Content release gate (T126)

Waits for the chapters feature and the content workstream: `npm run content:validate` must report
0 errors and `npm run content:stats` must meet the target for all six nl-es levels. Current sample
content: 120 exercises (20 per level), far below the target.
