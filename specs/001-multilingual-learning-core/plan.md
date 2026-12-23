# Implementation Plan: Multilingual Learning Core

**Branch**: `001-multilingual-learning-core` | **Date**: 2026-12-23 | **Spec**: [spec.md](./spec.md)

**Note**: This template is filled in by the `/speckit-plan` command; its definition describes the execution workflow.

## Summary

A local desktop app in which a Dutch speaker practises Spanish (A1–C2) with mixed reading,
writing, listening and speaking sessions, takes an adaptive placement test, gets mistake
explanations from a local AI, and tracks scores and spaced-repetition reviews over time.

Technical approach: Electron hosts a React UI and supervises three local services — MongoDB, an
Express API, and whisper.cpp for speech — all on `127.0.0.1` only. Explanations come from a
4B-parameter model run in-process with `node-llama-cpp`. Correctness is decided by a
deterministic checker, never by the AI. Course content is versioned JSON + audio validated
against a shared schema, so further languages are content-only additions. Details:
[research.md](./research.md).

## Technical Context

**Language/Version**: TypeScript 5.x on Node.js LTS (≥ 24) for tooling; Electron (current stable)
bundles its own Node runtime.

**Primary Dependencies**: Electron, electron-builder; Express, Mongoose, Zod; React, Vite,
react-router, react-i18next, React Aria Components, @tanstack/react-query; node-llama-cpp
(local LLM); whisper.cpp CLI (speech); multer (speech upload, R5); ts-fsrs (spaced repetition).
Content tooling: Piper TTS.

**Storage**: MongoDB Community (bundled `mongod`, per-user data folder, loopback only); course
content as JSON + Opus audio files in `content/`.

**Testing**: Vitest (unit + server integration with Supertest and mongodb-memory-server), React
Testing Library + vitest-axe, Playwright for Electron + @axe-core/playwright; eval scripts for
SC-004 and SC-008.

**Target Platform**: Desktop — Linux first (AppImage, .deb), then Windows 10+ and macOS 13+;
≥ 8 GB RAM, CPU-only inference supported.

**Project Type**: desktop-app (Electron shell + local Express API + React UI, npm workspaces).

**Performance Goals**: answer feedback < 2 s for 95% (SC-003); explanation text starts < 2 s and
completes < 10 s for 95% on the reference machine; speech recognition of a ≤ 10 s answer < 3 s;
app ready < 10 s after launch with models installed.

**Constraints**: Fully offline after one-time model setup (SC-009); no learner data leaves the
machine; services bound to `127.0.0.1` with token auth; RAM use ≤ ~6 GB with the AI model loaded;
WCAG 2.2 AA.

**Scale/Scope**: 1 learner per install; 1 course with content at release (nl-es, 6 levels,
~1,200 exercises target); ~12 screens; 4 more courses later as content only.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Check | Status |
|---|---|---|
| I. Local-First & Private | All features offline; data in local MongoDB; services on `127.0.0.1` + token + Host check (R2); local AI and speech (R4, R5); voice recordings deleted after scoring by default; export and delete (FR-024). Only network use: opt-in, disclosed one-time model download that sends no learner data (R12) — matches the constitution's "optional content download" clause. | ✅ Pass |
| II. Test-First | Tests before code for every task; each user story has a Playwright e2e test of its acceptance scenarios; checker, scoring, FSRS and placement logic unit-tested; API integration tests use a real `mongod` (R11). | ✅ Pass |
| III. Learning-Science Driven | Spaced repetition: FSRS, default parameters, retention 0.90 (R7); active recall: production exercises (translate, dictation, speak) in every session; immediate feedback after each answer. Measured by review accuracy (SC-006) and per-skill scores. | ✅ Pass |
| IV. Multilingual Content as Data | Courses are folders of validated JSON + audio (contracts/content-format.md); new language = new folder; UTF-8/NFC; `scriptDirection` supports RTL; UI strings in react-i18next. | ✅ Pass |
| V. Accessibility | React Aria Components; keyboard-only, screen-reader and 200% zoom validation (V12); no time limits (placement shows elapsed time only, R8); transcripts for all audio, shown after answering; result shown by text + icon, not colour alone; axe checks in component and e2e tests. | ✅ Pass |
| Stack & Constraints | MERN locally: MongoDB, Express, React, Node (Electron). Desktop shell chosen: Electron. Every runtime dependency justified in research.md. | ✅ Pass |
| Development Workflow | Followed spec → plan; tasks next. | ✅ Pass |

**Post-design re-check (after Phase 1)**: ✅ Still passing. The API contract never sends answers
before submission, the export covers only learner collections, and the model endpoints are the
only network path. Added complexity (bundled native binaries) is recorded below.

## Project Structure

### Documentation (this feature)

```text
specs/001-multilingual-learning-core/
├── plan.md              # This file
├── research.md          # Phase 0: decisions R1–R13
├── data-model.md        # Phase 1: collections, fields, state transitions
├── quickstart.md        # Phase 1: setup, tests, validation scenarios V1–V14
├── contracts/
│   ├── local-api.md     # UI ↔ server HTTP API
│   └── content-format.md# Course content files
├── checklists/
│   └── requirements.md  # Spec quality checklist
└── tasks.md             # Phase 2 output (/speckit-tasks — not created here)
```

### Source Code (repository root)

```text
package.json                 # npm workspaces root; scripts: dev, test, test:e2e, build, content:*
apps/
├── desktop/                 # Electron main + preload
│   ├── src/
│   │   ├── main.ts          # window, lifecycle, token, file dialogs
│   │   ├── services/        # start/stop mongod, server utilityProcess, health checks
│   │   └── preload.ts       # exposes API base URL + token to the UI
│   └── electron-builder.yml
├── server/                  # Express API (runs in utilityProcess)
│   ├── src/
│   │   ├── app.ts           # express app, auth + host middleware
│   │   ├── routes/          # courses, profile, sessions, placement, progress, data, models
│   │   ├── models/          # Mongoose schemas (data-model.md)
│   │   ├── services/
│   │   │   ├── checker/     # answer normalisation, diff, result (R6)
│   │   │   ├── scoring/     # points, session and per-skill scores
│   │   │   ├── review/      # FSRS scheduling (R7)
│   │   │   ├── placement/   # adaptive staircase (R8)
│   │   │   ├── sessions/    # exercise selection and mixing
│   │   │   ├── explain/     # node-llama-cpp prompt + streaming (R4)
│   │   │   ├── speech/      # whisper-cli wrapper, temp-file lifecycle (R5)
│   │   │   ├── content/     # loader, validation, import (R9)
│   │   │   └── models/      # model download, checksum, status (R12)
│   │   └── index.ts
│   └── tests/
│       ├── unit/
│       ├── integration/     # Supertest + mongodb-memory-server
│       └── contract/        # responses checked against shared Zod schemas
├── web/                     # React UI (Vite)
│   ├── src/
│   │   ├── screens/         # CourseSelect, Session, Summary, Placement, Progress, Settings, Setup
│   │   ├── components/      # exercise renderers per type, feedback, recorder, audio player
│   │   ├── api/             # typed client using shared schemas
│   │   └── i18n/nl.json     # all UI strings
│   └── tests/               # RTL + vitest-axe
packages/
└── shared/                  # Zod schemas + types: content format, API shapes, enums
content/
├── schema.json
└── nl-es/                   # manifest, A1–C2 JSON, audio/
tools/
├── content/                 # validate, generate audio with Piper, stats
└── eval/                    # SC-004 explanations, SC-008 speech
e2e/                         # Playwright tests, one file per user story
```

**Structure Decision**: npm workspaces monorepo with three apps matching the three runtime
processes (Electron main, Express server, React renderer) plus one shared package, so the API
and content schemas are defined once (constitution: simplest design that meets the spec). The
existing Python scaffold (`pyproject.toml`, `.python-version`, `src/language_app/`) is removed
(R13).

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| Bundled native binaries (`mongod`, `whisper-cli`) and a native Node add-on (node-llama-cpp) per platform | MongoDB is mandated locally; FR-010 and FR-017 require on-device speech and AI | Asking the learner to install them breaks SC-001; online services are forbidden by constitution I |
| Separate server process (utilityProcess) instead of in-window code | Long AI/speech work must not freeze the UI; standard HTTP keeps the API testable | Running in the main process blocks the window; IPC-only is not Express and is harder to test |
| Four workspaces | One per runtime process + shared schemas | A single package mixes browser and Node code and duplicates schemas |

## Risks

- **Content volume**: ~1,200 reviewed Spanish exercises with audio is the largest effort and is
  outside app code. Mitigation: a sample of ~20 per level for development; content tools
  (validate, audio generation, statistics per level and skill) in this feature.
- **CPU speed for explanations**: on slow machines a 4B model may miss the 10 s target.
  Mitigation: streaming, length cap, memory check with clear "unavailable" state; the model
  is a config value (R4).
- **Speech for learners' accents**: Dutch-accented Spanish may lower Whisper accuracy.
  Mitigation: tolerant matching for speaking (R6), retries, and the SC-008 eval with real
  recordings before release.
