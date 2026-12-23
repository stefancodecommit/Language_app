# Quickstart & Validation: Multilingual Learning Core

**Feature**: [spec.md](./spec.md) | **Plan**: [plan.md](./plan.md)

How to set up the project, run the tests, and check each user story end to end. Commands are
the planned `npm` scripts; the setup tasks create them.

## Prerequisites

- Linux, Windows or macOS; ≥ 8 GB RAM; ~5 GB free disk (models + MongoDB data).
- Node.js LTS (24 or newer) and npm. On Linux, e.g. via nvm:
  `curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/master/install.sh | bash`, then
  `nvm install --lts`.
- Git. A microphone and speakers for listening and speaking checks.
- No separate MongoDB, whisper.cpp or AI install: `npm run fetch:binaries` downloads the pinned
  `mongod` and `whisper-cli` binaries for development; the app downloads models on first start.

## Setup

```bash
npm install                 # installs all workspaces
npm run fetch:binaries      # mongod + whisper-cli for this platform, checksum-verified
npm run content:validate    # validates content/ against the schema (must report 0 errors)
```

## Tests

```bash
npm test                    # unit + integration (real mongod via mongodb-memory-server) + component/axe
npm run test:e2e            # Playwright against the built Electron app, fake AI/speech
npm run eval:explanations   # SC-004: 50 fixed mistakes, real local model, writes a review sheet
npm run eval:speech         # SC-008: 100 recorded Spanish answers, real Whisper model
```

All of `npm test` and `npm run test:e2e` must pass before any commit (constitution II).

## Run

```bash
npm run dev                 # Electron window + Vite hot reload
```

On first start the setup screen offers the model download (~3 GB) or picking local files. The
download runs in the background; practice can start straight away (FR-028).

## Validation scenarios

| # | Story | Steps | Expected |
|---|---|---|---|
| V1 | US1 | Choose "Spaans", level A1, start a session, answer every exercise | 10–20 exercises; ≥ 3 skills in this session, all 4 across two sessions; feedback < 2 s each; summary with overall and per-skill score |
| V2 | US1 | Answer a writing item with a missing accent (e.g. "esta" for "está") | "Bijna goed", accent highlighted, 5 points |
| V3 | US1 | Answer a speaking item aloud; then mumble one | Recognised text shown and scored; mumbled answer asks to try again (max 3) |
| V4 | US1 | Unplug/deny the microphone, start a session | Speaking items offered to skip; score not lowered |
| V5 | US2 | Placement for Spaans: answer right up to B1, wrong above | Recommends B1; accepting sets the course to B1 |
| V6 | US2 | Close the app mid-placement, reopen | Test resumes at the same item |
| V7 | US3 | Write "yo es estudiante", ask for an explanation | Dutch text naming the conjugation of *ser*, correct "Soy estudiante." shown, starts within 2 s, done within 10 s |
| V8 | US3 | Turn explanations off / remove the model, ask again | Clear message; correct answer still shown; session continues |
| V9 | US4 | Do 3 sessions over (simulated) days with mistakes | History lists 3 sessions; earlier mistakes return as review items when due |
| V10 | US4 | Export data, then delete all data | Readable JSON with all results; after delete, progress is empty |
| V11 | All | Disconnect the network, run V1, V3 and V7 | All work (SC-009) |
| V12 | All | Do V1 and V5 with keyboard only, with a screen reader (Orca/NVDA), and at 200% zoom | Fully usable; nothing clipped at 200%; axe reports no violations |
| V13 | Content | Break a level file (remove an `answers` field), restart | Clear error naming file, id and field; course hidden, others unaffected |
| V14 | First run | Fresh install, accept the download, close the setup screen and start Spaans A1 | First exercise answered within 2 minutes; speaking items skipped with "nog niet beschikbaar" until the speech model is ready (SC-001) |

Detailed request/response shapes: [contracts/local-api.md](./contracts/local-api.md). Content
format: [contracts/content-format.md](./contracts/content-format.md).
