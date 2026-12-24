---

description: "Task list for 001-multilingual-learning-core"
---

# Tasks: Multilingual Learning Core

**Input**: Design documents from `/specs/001-multilingual-learning-core/`

**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md),
[data-model.md](./data-model.md), [contracts/](./contracts/), [quickstart.md](./quickstart.md)

**Tests**: REQUIRED. Constitution principle II (Test-First, non-negotiable) applies: every test
task MUST be written and seen failing before the implementation tasks that follow it.

**Organization**: Tasks are grouped by user story so each story can be implemented and tested
on its own.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies on incomplete tasks)
- **[Story]**: Which user story this task belongs to (US1–US4)
- Paths follow the plan's npm-workspaces layout: `apps/desktop`, `apps/server`, `apps/web`,
  `packages/shared`, `content/`, `tools/`, `e2e/`
- Research decisions are cited as R1–R13 ([research.md](./research.md)); API shapes are in
  [contracts/local-api.md](./contracts/local-api.md); the content format is in
  [contracts/content-format.md](./contracts/content-format.md)

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Replace the Python scaffold with the Node workspace layout and its tooling

- [X] T001 Remove the Python scaffold (`pyproject.toml`, `.python-version`, `src/language_app/`) and rewrite `.gitignore` for Node (node_modules, dist, out, .vite, coverage, test-results, playwright-report, `bin/`, `models/`) per R13
- [X] T002 Create root `package.json` with npm workspaces (`apps/*`, `packages/*`) and scripts `dev`, `build`, `test`, `test:e2e`, `content:validate`, `content:audio`, `fetch:binaries`, `eval:explanations`, `eval:speech`; add `.nvmrc` with `26`
- [X] T003 [P] Create `tsconfig.base.json` (strict, ES2023, NodeNext) and extend it from each workspace's `tsconfig.json`
- [X] T004 [P] Configure ESLint (typescript-eslint, eslint-plugin-react-hooks, eslint-plugin-jsx-a11y) and Prettier in `eslint.config.js` and `.prettierrc`
- [X] T005 [P] Create the `packages/shared` workspace (`packages/shared/package.json`, `packages/shared/src/index.ts`) with Zod as dependency
- [X] T006 [P] Create the `apps/server` workspace (`apps/server/package.json`, `apps/server/src/index.ts`) with express, mongoose, multer, zod and dev deps vitest, supertest, mongodb-memory-server
- [X] T007 [P] Create the `apps/web` workspace with Vite + React + TypeScript (`apps/web/package.json`, `apps/web/vite.config.ts`, `apps/web/index.html`, `apps/web/src/main.tsx`) with react-router, react-i18next, react-aria-components, @tanstack/react-query and dev deps @testing-library/react, vitest-axe, jsdom
- [X] T008 [P] Create the `apps/desktop` Electron workspace (`apps/desktop/package.json`, `apps/desktop/src/main.ts`, `apps/desktop/src/preload.ts`, `apps/desktop/electron-builder.yml`) per R1
- [X] T009 Configure Vitest projects for shared, server, web and tools in `vitest.workspace.ts`, with coverage reporting
- [X] T010 [P] Configure Playwright for Electron in `playwright.config.ts` and a launch fixture in `e2e/fixtures/app.ts` that starts the built app with `LANGAPP_FAKE_SPEECH=1`, `LANGAPP_FAKE_LLM=1` and a temporary data directory
- [X] T011 Write failing tests in `tools/binaries/fetch.test.ts` (mocked downloads): a checksum mismatch is rejected and the partial file removed; an unsupported platform gives a clear error; an already-present binary with a valid checksum is not downloaded again
- [X] T012 Write `tools/binaries/fetch.ts` and `tools/binaries/manifest.json`: download pinned `mongod` and `whisper-cli` builds for the current platform into `bin/<platform>/`, verifying SHA-256 (R3, R5)
- [X] T013 [P] Rewrite `README.md`: what the app is, prerequisites, and a link to `specs/001-multilingual-learning-core/quickstart.md`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Shared schemas, secure local server, content import, profile, answer checker,
model setup, desktop process supervision, and the UI shell

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

### Shared schemas

- [X] T014 [P] Write failing tests in `packages/shared/tests/content-schema.test.ts`: the three example exercises and the manifest in contracts/content-format.md pass; each validation rule 2–5 fails with a path naming file, exercise id and field
- [X] T015 [P] Define enums `Level` (ordered A1–C2), `Skill`, `Result`, `ExerciseType` and the `CourseId` pattern in `packages/shared/src/enums.ts` (data-model.md "Common types")
- [X] T016 Implement the content Zod schema in `packages/shared/src/content/schema.ts` per contracts/content-format.md, enforcing data-model.md Course.sourceLang, Course.scriptDirection, Course.levels, Course.contentVersion and Exercise._id, Exercise.courseId, Exercise.level, Exercise.skill, Exercise.type, Exercise.prompt, Exercise.choices, Exercise.answers, Exercise.transcript, Exercise.readingAid; add `tools/content/export-schema.ts` that writes `content/schema.json`
- [X] T017 [P] Define the shared error envelope and error codes in `packages/shared/src/api/common.ts` (contracts/local-api.md "Common rules")

### Secure local server

- [X] T018 [P] Create the test DB helper `apps/server/tests/helpers/db.ts` (starts a real `mongod` with mongodb-memory-server, clears collections between tests)
- [X] T019 [P] Write failing integration tests in `apps/server/tests/integration/security.test.ts`: missing or wrong token → 401, wrong `Host` header → 403, correct token and `127.0.0.1:<port>` → 200, errors use the shared envelope
- [X] T020 Implement the Express app with JSON parsing, token auth, Host check and error handler in `apps/server/src/app.ts`, `apps/server/src/middleware/auth.ts`, `apps/server/src/middleware/errors.ts` (R2)
- [X] T021 Implement the MongoDB connection module in `apps/server/src/db.ts` (URI from env, NFC-normalising string setter plugin)

### Content models and import

- [X] T022 [P] Write failing tests in `apps/server/tests/integration/content-models.test.ts` for Course and Exercise schema rules and indexes
- [X] T023 [P] Implement the Course model in `apps/server/src/models/course.ts` (data-model.md Course._id, Course.name, Course.sourceLang, Course.targetLang, Course.scriptDirection, Course.levels, Course.contentVersion, Course.speechLanguage)
- [X] T024 [P] Implement the Exercise model with indexes `{courseId, level, skill}` and `{courseId, placement, level}` in `apps/server/src/models/exercise.ts` (data-model.md Exercise._id, Exercise.courseId, Exercise.level, Exercise.skill, Exercise.type, Exercise.instruction, Exercise.prompt, Exercise.choices, Exercise.answers, Exercise.acceptAlso, Exercise.readingAid, Exercise.grammarTags, Exercise.transcript, Exercise.placement)
- [X] T025 [P] Write failing tests in `apps/server/tests/integration/content-import.test.ts` with fixture courses in `apps/server/tests/fixtures/content/`: valid course imports; unchanged `contentVersion` skips import; changed version re-imports; missing audio or invalid field rejects the whole course with the error format of rule 7 while another valid course still imports; strings are NFC-normalised
- [X] T026 Implement the content importer in `apps/server/src/services/content/import.ts` (validation rules 1–7 of contracts/content-format.md, errors exposed for `/system/status`)

### Learner profile and system status

- [X] T027 [P] Write failing tests in `apps/server/tests/integration/profile.test.ts` for `GET /courses` (only courses with content), `GET/PATCH /profile`, `PUT /profile/courses/:courseId/level` (rejects levels without content) and `GET /system/status`
- [X] T028 Implement the LearnerProfile model in `apps/server/src/models/learner-profile.ts`, created on first start (data-model.md LearnerProfile._id, LearnerProfile.uiLanguage, LearnerProfile.activeCourseId, LearnerProfile.courses, LearnerProfile.keepRecordings, LearnerProfile.features, LearnerProfile.createdAt)
- [X] T029 Define the profile and course API schemas in `packages/shared/src/api/profile.ts` and implement `apps/server/src/routes/courses.ts`, `apps/server/src/routes/profile.ts`, `apps/server/src/routes/system.ts`

### Answer checker (used by US1 and US2)

- [X] T030 [P] Write failing unit tests in `apps/server/tests/unit/checker.test.ts` covering R6: normalisation (NFC, case, spaces, `¿¡.,!?;:"'`), accepted alternatives, missing-diacritic → almost, one typo in answers ≥ 4 letters → almost, shorter answers strict, diff positions, mistake categories (missing word, extra word, wrong word, word order, accent), speaking mode ignoring diacritics and punctuation
- [X] T031 Implement the checker as a pure function in `apps/server/src/services/checker/index.ts`, returning the values for data-model.md AnswerAttempt.result and AnswerAttempt.diff

### Model setup and feature availability (R4, R5, R12)

- [X] T032 [P] Write failing tests in `apps/server/tests/integration/models.test.ts`: `GET /models` states; download writes to the models folder and verifies SHA-256 (mismatch → `invalid`); import from a local path verifies checksum; the download request carries no learner data (assert the mocked fetch URL and empty body)
- [X] T033 Create `apps/server/src/config/models.json` (Qwen3-4B-Instruct Q4_K_M, Whisper `small`, Whisper `base` fallback: id, purpose, URL, size, SHA-256) and implement `apps/server/src/services/models/index.ts` and `apps/server/src/routes/models.ts`
- [X] T034 [P] Write failing unit tests in `apps/server/tests/unit/features.test.ts`: free memory below 5 GB → explanations `unavailable`; missing model → feature `unavailable`; otherwise `on`
- [X] T035 Implement the feature check in `apps/server/src/services/system/features.ts`, updating data-model.md LearnerProfile.features at startup
- [X] T036 Implement the server entry point in `apps/server/src/index.ts`: read port, token, DB URI, data and content dirs from env, connect, run content import and feature check, listen on `127.0.0.1` only

### Desktop process supervision (R1–R3)

- [X] T037 [P] Write failing unit tests in `apps/desktop/tests/services.test.ts`: free-port selection, `mongod` args include `--bind_ip 127.0.0.1`, the random port and the per-user `dbPath`; the token is 32+ random bytes; the server receives port, token and DB URI via env
- [X] T038 Implement the `mongod` supervisor in `apps/desktop/src/services/mongod.ts` (start, health check, clean shutdown)
- [X] T039 Implement the server `utilityProcess` supervisor in `apps/desktop/src/services/server.ts` (start, restart on crash, health check)
- [X] T040 Implement window creation, the preload bridge exposing `{ apiBase, token }`, and an IPC file-picker for model import in `apps/desktop/src/main.ts` and `apps/desktop/src/preload.ts` (context isolation on, node integration off)

### UI shell

- [X] T041 [P] Set up react-i18next with Dutch strings in `apps/web/src/i18n/index.ts` and `apps/web/src/i18n/nl.json`; no hard-coded UI text (FR-027)
- [X] T042 [P] Implement the typed API client in `apps/web/src/api/client.ts` (token header from preload, shared Zod response parsing, error envelope to Dutch messages)
- [X] T043 [P] Write failing tests in `apps/web/tests/layout.test.tsx`: skip link, landmarks, focus moves to the heading on route change, `lang` and `dir` set, no axe violations
- [X] T044 Implement the app shell, router and layout in `apps/web/src/App.tsx` and `apps/web/src/components/Layout.tsx`
- [X] T045 [P] Write failing tests in `apps/web/tests/setup-screen.test.tsx`: the screen explains what is downloaded, from where, its size and that no learner data is sent; download needs explicit consent; progress is announced; "choose file" path works; the screen can be skipped or closed while the download continues in the background, and practice is reachable immediately (FR-028); no axe violations
- [X] T046 Implement the first-run Setup screen in `apps/web/src/screens/Setup.tsx` (skippable, background download per R12 "First run without waiting")

### Development content

- [X] T047 Write failing tests in `tools/content/validate.test.ts` and `tools/content/generate-audio.test.ts`: the valid fixture course gives 0 errors and exit code 0; a broken file gives the error format of contracts/content-format.md rule 7 and exit code 1; audio generation skips files that already exist and fails with a clear message when Piper is missing (mocked)
- [X] T048 Implement `tools/content/validate.ts` (`npm run content:validate`) and `tools/content/generate-audio.ts` (`npm run content:audio`, Piper TTS Spanish voice, Opus `.ogg`) per R9
- [X] T049 Create sample content `content/nl-es/manifest.json` and `content/nl-es/A1.json` … `content/nl-es/C2.json` with ~20 exercises per level (≥ 4 per skill, ≥ 12 with `placement: true`, covering all 4 skills), generate the audio into `content/nl-es/audio/`, and confirm `npm run content:validate` reports 0 errors

**Checkpoint**: the app starts, shows the skippable Setup screen, imports content, and the API is
reachable only with the token on 127.0.0.1

---

## Phase 3: User Story 1 - Practise a mixed-skill session in a chosen course (Priority: P1) 🎯 MVP

**Goal**: Choose Spaans and a level, practise a mixed session of 10–20 exercises over the four
skills with instant feedback, and see the overall and per-skill score

**Independent Test**: Choose "Dutch → Spanish, A1", complete a session, and confirm it contained
all four skill types across two sessions, that feedback appeared after each answer, and that the
summary shows the overall and per-skill score (quickstart V1–V4)

### Tests for User Story 1 ⚠️ (write first, must fail)

- [X] T050 [P] [US1] Write contract tests in `apps/server/tests/contract/sessions.contract.test.ts`: every session response matches the shared schemas; `ExerciseView` never contains `answers`, `acceptAlso` or `transcript`
- [X] T051 [P] [US1] Write integration tests in `apps/server/tests/integration/sessions.test.ts`: start returns 10–20 unique exercises with ≥ 3 skills, and two consecutive sessions together cover all 4; feedback for correct, almost, incorrect; skip with `no-microphone` or `speech-unavailable` (speech model not ready) is excluded from points possible; complete returns overall and per-skill %; only one in-progress session per course and it is returned again on start (resume); abandon → 204; a level with too few exercises gives a shorter session without repeats
- [X] T052 [P] [US1] Write unit tests in `apps/server/tests/unit/scoring.test.ts`: 10/5/0 points, skipped excluded, percentages rounded to whole numbers, per-skill `null` when a skill had no exercises
- [X] T053 [P] [US1] Write unit tests in `apps/server/tests/unit/session-select.test.ts`: skill mixing rule (FR-006), no duplicates, uses a review-item provider that may return an empty list
- [X] T054 [P] [US1] Write unit tests in `apps/server/tests/unit/speech.test.ts` with a mocked `whisper-cli`: language passed is the course's `speechLanguage`; temp WAV is deleted after scoring unless `keepRecordings` is on; low confidence or empty text → `speech_uncertain` with `triesLeft`; the 3rd uncertain try is scored as incorrect; text is checked in speaking mode
- [X] T055 [P] [US1] Write component tests in `apps/web/tests/exercises.test.tsx` for every exercise type (multiple-choice, text-answer, translate, dictation, speak): keyboard-only operation, accessible names, audio replay button, reading aid only at A1–A2, no axe violations
- [X] T056 [P] [US1] Write component tests in `apps/web/tests/feedback.test.tsx`: result shown as text + icon (not colour only), expected answer and "also acceptable" answers shown, accent difference highlighted, transcript shown after answering, result announced via live region
- [X] T057 [P] [US1] Write component tests in `apps/web/tests/recorder.test.tsx` and unit tests in `apps/web/tests/wav.test.ts`: recording start/stop by keyboard, microphone denied → skip offered, output is 16 kHz mono WAV
- [X] T058 [P] [US1] Write the end-to-end test `e2e/us1-practice.spec.ts` covering US1 acceptance scenarios 1–4 and 6 and quickstart V1–V4, with fake speech

### Implementation for User Story 1

- [X] T059 [P] [US1] Define `ExerciseView`, `AttemptFeedback` and `SessionSummary` and the session request schemas in `packages/shared/src/api/sessions.ts`
- [X] T060 [US1] Implement the Session model with embedded AnswerAttempt in `apps/server/src/models/session.ts` with index `{courseId, completedAt}` and the session state transitions (data-model.md Session.courseId, Session.level, Session.status, Session.exerciseIds, Session.reviewExerciseIds, Session.attempts, Session.score, Session.reviewAccuracy, Session.levelUpSuggested, Session.startedAt, Session.completedAt; AnswerAttempt.exerciseId, AnswerAttempt.skill, AnswerAttempt.response, AnswerAttempt.speechConfidence, AnswerAttempt.tries, AnswerAttempt.result, AnswerAttempt.points, AnswerAttempt.diff, AnswerAttempt.explanation, AnswerAttempt.answeredAt). In US1 `reviewExerciseIds` stays empty, `reviewAccuracy` is `null` and `levelUpSuggested` is `false`
- [X] T061 [P] [US1] Implement scoring in `apps/server/src/services/scoring/index.ts` (data-model.md AnswerAttempt.points, Session.score)
- [X] T062 [P] [US1] Implement exercise selection in `apps/server/src/services/sessions/select.ts` with an injectable review-item provider that returns `[]` by default
- [X] T063 [P] [US1] Implement the speech service in `apps/server/src/services/speech/whisper.ts` (spawn `whisper-cli`, parse text and token probabilities, temp-file lifecycle per R5 and data-model.md LearnerProfile.keepRecordings) and a deterministic fake in `apps/server/src/services/speech/fake.ts` used when `LANGAPP_FAKE_SPEECH=1`
- [X] T064 [US1] Implement the session service in `apps/server/src/services/sessions/index.ts` (start/resume, answer, speech answer, skip, complete, abandon) using the checker, scoring and speech services; when the speech feature is not ready, speaking items are offered as skip with reason `speech-unavailable` (FR-028); session length per data-model.md Session.exerciseIds
- [X] T065 [US1] Implement the session routes in `apps/server/src/routes/sessions.ts` per contracts/local-api.md "Practice sessions", with multer for the speech upload (max 2 MB, WAV only)
- [X] T066 [P] [US1] Implement the CourseSelect screen in `apps/web/src/screens/CourseSelect.tsx` (installed courses, level picker limited to levels with content, "start at A1")
- [X] T067 [P] [US1] Implement `apps/web/src/components/AudioPlayer.tsx`, `apps/web/src/components/Recorder.tsx` and `apps/web/src/lib/wav.ts`
- [X] T068 [P] [US1] Implement the exercise components in `apps/web/src/components/exercises/` (`MultipleChoice.tsx`, `TextAnswer.tsx`, `Translate.tsx`, `Dictation.tsx`, `Speak.tsx`) with React Aria Components, using data-model.md Exercise.readingAid only at A1–A2
- [X] T069 [P] [US1] Implement the Feedback component in `apps/web/src/components/Feedback.tsx`
- [X] T070 [US1] Implement the Session screen in `apps/web/src/screens/Session.tsx` (progress indicator, resume, skip when there is no microphone or audio, speaking retry message)
- [X] T071 [US1] Implement the Summary screen in `apps/web/src/screens/Summary.tsx` (overall and per-skill score as text and an accessible bar list)
- [X] T072 [US1] Add all US1 UI strings to `apps/web/src/i18n/nl.json` and run `npm test` and `e2e/us1-practice.spec.ts` until they pass

**Checkpoint**: US1 is fully usable on its own — this is the MVP

---

## Phase 4: User Story 2 - Take a placement test to start at the right level (Priority: P2)

**Goal**: An adaptive test over all four skills recommends a level from A1 to C2, which the
learner accepts or overrides

**Independent Test**: Placement for "Dutch → Spanish" answering correctly up to B1 and wrong
above recommends B1, and the course then opens at B1 (quickstart V5–V6)

### Tests for User Story 2 ⚠️ (write first, must fail)

- [X] T073 [P] [US2] Write unit tests in `apps/server/tests/unit/placement-engine.test.ts` for R8: start at A2; ≥ 75% up, ≤ 33% down, otherwise one more block then stop; settles at passed N / failed N+1; max 8 blocks; no time limit is ever enforced (elapsed time is recorded only); all wrong → A1; all right → C2; correct-up-to-B1 pattern → B1; every two blocks contain all 4 skills; per-skill %
- [X] T074 [P] [US2] Write integration tests in `apps/server/tests/integration/placement.test.ts`: start/resume after restart at the same item; answer feedback contains only `result` (no expected answer); speaking answers via multipart; abandon and restart; retake stores a new result and keeps the old one in `GET /courses/:courseId/placement`; accepting sets the course level
- [X] T075 [P] [US2] Write contract tests in `apps/server/tests/contract/placement.contract.test.ts` for all placement endpoints against the shared schemas
- [X] T076 [P] [US2] Write component tests in `apps/web/tests/placement.test.tsx`: start offer vs. "start at A1" for a new course; progress and elapsed time shown and announced, no countdown, pause and resume available (WCAG 2.2.1); result screen with recommended level, per-skill indication, accept and "choose another level"; no axe violations
- [X] T077 [P] [US2] Write the end-to-end test `e2e/us2-placement.spec.ts` covering US2 acceptance scenarios 1–4 and quickstart V5–V6

### Implementation for User Story 2

- [X] T078 [P] [US2] Define the placement API schemas (`PlacementResult`, block and answer shapes) in `packages/shared/src/api/placement.ts`
- [X] T079 [P] [US2] Implement the PlacementTest model in `apps/server/src/models/placement-test.ts` with its state transitions (data-model.md PlacementTest.courseId, PlacementTest.status, PlacementTest.blocks, PlacementTest.currentLevel, PlacementTest.recommendedLevel, PlacementTest.perSkill, PlacementTest.chosenLevel, PlacementTest.startedAt, PlacementTest.completedAt, PlacementTest.elapsedMs)
- [X] T080 [P] [US2] Implement the pure staircase engine in `apps/server/src/services/placement/engine.ts` (R8)
- [X] T081 [US2] Implement the placement service in `apps/server/src/services/placement/index.ts` (item selection from `placement: true` exercises, save after every answer, reuse checker and speech services)
- [X] T082 [US2] Implement the placement routes in `apps/server/src/routes/placement.ts` per contracts/local-api.md "Placement tests"
- [X] T083 [US2] Implement the Placement and PlacementResult screens in `apps/web/src/screens/Placement.tsx` and `apps/web/src/screens/PlacementResult.tsx`, reusing the US1 exercise components in placement mode (no expected answer shown)
- [X] T084 [US2] Update `apps/web/src/screens/CourseSelect.tsx` to offer the placement test or a start at A1 for a course that has not been started
- [X] T085 [US2] Add US2 strings to `apps/web/src/i18n/nl.json` and run `npm test` and `e2e/us2-placement.spec.ts` until they pass

**Checkpoint**: US1 and US2 both work independently

---

## Phase 5: User Story 3 - Understand mistakes through explanations (Priority: P3)

**Goal**: For a wrong or almost-correct answer, a local AI explains the mistake in Dutch, based
on the learner's actual answer, without any network use

**Independent Test**: Answer "yo es estudiante", ask for an explanation, and get a Dutch text
naming the *ser* conjugation with "Soy estudiante." shown (quickstart V7–V8)

### Tests for User Story 3 ⚠️ (write first, must fail)

- [X] T086 [P] [US3] Write unit tests in `apps/server/tests/unit/explain-prompt.test.ts`: the prompt contains the exercise prompt, expected and accepted answers, the learner's answer, the checker's mistake category and grammar tags, requires Dutch, and caps length at ~120 words
- [X] T087 [P] [US3] Write integration tests in `apps/server/tests/integration/explanation.test.ts` with the fake LLM: SSE `delta` events then `done`; the explanation is stored and returned again without regenerating; only incorrect or almost attempts are allowed (others → `validation_failed`); feature unavailable → `503 feature_unavailable`; no outgoing network connection is made (block sockets other than 127.0.0.1 in the test)
- [X] T088 [P] [US3] Write integration tests in `apps/server/tests/integration/also-acceptable.test.ts`: an answer in data-model.md Exercise.acceptAlso is scored correct and returned in `alsoAcceptable` (US3 scenario 2)
- [X] T089 [P] [US3] Write component tests in `apps/web/tests/explanation.test.tsx`: "Leg uit" button only for incorrect/almost; streamed text in a polite live region; the content's expected answer stays visible above the AI text; unavailable message; no axe violations
- [X] T090 [P] [US3] Write the end-to-end test `e2e/us3-explanations.spec.ts` covering US3 acceptance scenarios 1–3 and quickstart V7–V8

### Implementation for User Story 3

- [X] T091 [P] [US3] Implement the prompt builder in `apps/server/src/services/explain/prompt.ts` (R4 grounding rules)
- [X] T092 [P] [US3] Implement the local LLM service in `apps/server/src/services/explain/llama.ts` with node-llama-cpp (lazy model load from the models folder, streaming, token cap) and a deterministic fake in `apps/server/src/services/explain/fake.ts` used when `LANGAPP_FAKE_LLM=1`
- [X] T093 [US3] Implement the explanation service in `apps/server/src/services/explain/index.ts`, storing the result in data-model.md AnswerAttempt.explanation and respecting LearnerProfile.features
- [X] T094 [US3] Implement `POST /sessions/:id/attempts/:index/explanation` as a server-sent event stream in `apps/server/src/routes/explanations.ts` per contracts/local-api.md "Explanations"
- [X] T095 [US3] Implement the ExplanationPanel in `apps/web/src/components/ExplanationPanel.tsx` and add it to `apps/web/src/components/Feedback.tsx`
- [X] T096 [P] [US3] Create 50 real Spanish mistakes with expected mistake types in `tools/eval/fixtures/explanations.json` and the eval script `tools/eval/explanations.ts` (`npm run eval:explanations`) that runs the real model and writes a review sheet plus timings for SC-003 and SC-004
- [X] T097 [US3] Add US3 strings to `apps/web/src/i18n/nl.json` and run `npm test` and `e2e/us3-explanations.spec.ts` until they pass

**Checkpoint**: US1–US3 work independently; explanations never block practice

---

## Phase 6: User Story 4 - Track progress and review earlier results (Priority: P4)

**Goal**: A progress overview per course, spaced-repetition review of earlier mistakes inside
sessions, level-up suggestions, and export/delete of all learner data

**Independent Test**: Three Spanish sessions on (simulated) different days with known mistakes
show in the history, and the mistakes come back as review items when due (quickstart V9–V10)

### Tests for User Story 4 ⚠️ (write first, must fail)

- [X] T098 [P] [US4] Write unit tests in `apps/server/tests/unit/review.test.ts`: incorrect → Again, almost → Hard, correct → Good; new item created on first incorrect/almost; due dates move further out after Good; desired retention 0.90 (R7)
- [X] T099 [P] [US4] Write unit tests in `apps/server/tests/unit/level-up.test.ts`: suggestion only when the last 5 completed sessions at the current level average ≥ 80%; fewer than 5 sessions → no suggestion; no suggestion at C2
- [X] T100 [P] [US4] Write integration tests in `apps/server/tests/integration/review.test.ts` with a controllable clock: mistakes become review items; due items fill at most 30% of a new session and are marked `isReview`; `reviewAccuracy` is stored on completion; items from other courses are not mixed in; an item is marked `explained` when the learner read an explanation for that mistake
- [X] T101 [P] [US4] Write integration tests in `apps/server/tests/integration/progress.test.ts`: `GET /courses/:courseId/progress` and paged session history per contracts/local-api.md; courses kept separate; `explainedReviewAccuracy` = share of explained items answered correctly at their first review (SC-010); data survives a server restart (SC-005)
- [X] T102 [P] [US4] Write integration tests in `apps/server/tests/integration/data.test.ts`: export contains LearnerProfile, all Session, PlacementTest and ReviewItem documents and a format version, and no content collections; delete without `{"confirm":"VERWIJDER"}` → `validation_failed`; delete removes all learner collections and the stored recordings and keeps content
- [X] T103 [P] [US4] Write component tests in `apps/web/tests/progress.test.tsx` and `apps/web/tests/settings.test.tsx`: score trend has a table alternative, per-skill strengths and weak grammar tags are listed, the level-up prompt is accessible, and delete needs explicit confirmation; no axe violations
- [X] T104 [P] [US4] Write the end-to-end test `e2e/us4-progress.spec.ts` covering US4 acceptance scenarios 1–5 and quickstart V9–V10

### Implementation for User Story 4

- [X] T105 [P] [US4] Define the progress, history and export schemas in `packages/shared/src/api/progress.ts`
- [X] T106 [P] [US4] Implement the ReviewItem model with the unique index `{courseId, exerciseId}` and index `{courseId, 'fsrs.due'}` in `apps/server/src/models/review-item.ts` (data-model.md ReviewItem.courseId, ReviewItem.exerciseId, ReviewItem.fsrs, ReviewItem.history, ReviewItem.explained)
- [X] T107 [US4] Implement the review service with ts-fsrs in `apps/server/src/services/review/index.ts` (create/update items, due-item provider for selection)
- [X] T108 [US4] Wire review into sessions: pass the due-item provider to `apps/server/src/services/sessions/select.ts` and update `apps/server/src/services/sessions/index.ts` to update review items after each answer and to set data-model.md Session.reviewExerciseIds and Session.reviewAccuracy
- [X] T109 [P] [US4] Implement the level-up rule in `apps/server/src/services/progress/level-up.ts` and set data-model.md Session.levelUpSuggested on completion
- [X] T110 [US4] Implement the progress aggregation in `apps/server/src/services/progress/index.ts` and the routes in `apps/server/src/routes/progress.ts` (data-model.md "Derived views")
- [X] T111 [US4] Implement export and delete in `apps/server/src/services/data/index.ts` and `apps/server/src/routes/data.ts` per contracts/local-api.md "Data control"
- [X] T112 [P] [US4] Implement the Progress screen in `apps/web/src/screens/Progress.tsx` (current level, score trend chart with a data table, per-skill scores, weak tags, placement history)
- [X] T113 [P] [US4] Implement the Settings screen in `apps/web/src/screens/Settings.tsx` (export via the desktop save dialog, delete all data with confirmation, keep-recordings toggle for data-model.md LearnerProfile.keepRecordings, feature on/off states)
- [X] T114 [US4] Add the level-up prompt to `apps/web/src/screens/Summary.tsx` and show the review-item mark in `apps/web/src/screens/Session.tsx`
- [X] T115 [US4] Add US4 strings to `apps/web/src/i18n/nl.json` and run `npm test` and `e2e/us4-progress.spec.ts` until they pass

**Checkpoint**: all four user stories work independently and together

---

## Phase 7: Polish & Cross-Cutting Concerns

**Purpose**: Offline, accessibility, performance and packaging checks across all stories

- [X] T116 [P] Write `e2e/offline.spec.ts`: with all non-loopback network blocked, run a full session with speaking, a placement block and an explanation (SC-009, quickstart V11)
- [X] T117 [P] Write `e2e/a11y.spec.ts`: axe scan of every screen, keyboard-only walk-through of US1 and US2, and every screen at 200% zoom with no clipped or overlapping content (constitution V, SC-007, quickstart V12)
- [X] T118 [P] Write `e2e/content-errors.spec.ts`: a broken level file shows the error from contracts/content-format.md rule 7 on `/system/status`, hides the course, and keeps the app usable (quickstart V13)
- [X] T119 [P] Write `apps/web/tests/rtl.test.tsx` with a fixture course whose data-model.md Course.scriptDirection is `rtl`: prompts and answer fields render right-to-left
- [ ] T120 [P] Create 100 recorded Spanish answers by Dutch speakers with labels in `tools/eval/fixtures/speech/` and the eval script `tools/eval/speech.ts` (`npm run eval:speech`), tuning the uncertainty threshold in `apps/server/src/services/speech/whisper.ts` to reach SC-008
- [X] T121 [P] Implement `tools/content/stats.ts` reporting exercises per level and skill against the R9 target (≥ 200 per level, ≥ 20% per skill)
- [ ] T122 Measure feedback, explanation, speech and startup times on the reference machine with `tools/eval/perf.ts` and record the results against the plan's performance goals in `specs/001-multilingual-learning-core/perf-results.md`
- [X] T123 [P] Write `e2e/first-run.spec.ts`: on a fresh data folder, accept the download (served slowly by a local fake), close the setup screen, and answer the first Spaans A1 exercise within 2 minutes; speaking items show "nog niet beschikbaar" until the fake model is ready (SC-001, FR-028, quickstart V14)
- [X] T124 Configure Linux packaging (AppImage and .deb) bundling `bin/linux-x64/` in `apps/desktop/electron-builder.yml`, build it, and confirm a clean install reaches the Setup screen
- [X] T125 Review security: Electron `contextIsolation`, `sandbox`, CSP in `apps/web/index.html`, navigation and new-window blocking in `apps/desktop/src/main.ts`; confirm no endpoint returns answers before submission
- [ ] T126 Release gate for FR-003: once the content workstream is done, `npm run content:validate` reports 0 errors and `tools/content/stats.ts` shows the R9 target for all six nl-es levels (≥ 200 exercises per level, ≥ 20% per skill); record the numbers in `specs/001-multilingual-learning-core/validation.md`
- [ ] T127 Run every quickstart.md validation scenario V1–V14 by hand and record the results in `specs/001-multilingual-learning-core/validation.md`

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: no dependencies
- **Foundational (Phase 2)**: depends on Setup; BLOCKS all user stories
- **User Stories (Phases 3–6)**: each depends only on Foundational
- **Polish (Phase 7)**: depends on all four user stories

### User Story Dependencies

- **US1 (P1)**: after Foundational; no dependency on other stories
- **US2 (P2)**: after Foundational; reuses the checker and speech service. If US1 is not done,
  the US1 exercise components and the speech service MUST be built first (they are listed in
  US1)
- **US3 (P3)**: needs sessions with attempts to explain, so it builds on US1's Session model
  and Feedback component
- **US4 (P4)**: needs completed sessions, so it builds on US1. It plugs into the selection
  provider and session completion that US1 prepared

Recommended order: US1 → US2 → US3 → US4 (US2 and US3 can run in parallel after US1).

### Within Each User Story

- Tests are written first and MUST fail before implementation (constitution II)
- Shared schemas and models → services → routes → screens → e2e green
- Commit after each task or logical group, with all tests passing

---

## Parallel Example: User Story 1

```bash
# All US1 tests together (different files):
Task: "Contract tests in apps/server/tests/contract/sessions.contract.test.ts"
Task: "Integration tests in apps/server/tests/integration/sessions.test.ts"
Task: "Unit tests in apps/server/tests/unit/scoring.test.ts"
Task: "Unit tests in apps/server/tests/unit/speech.test.ts"
Task: "Component tests in apps/web/tests/exercises.test.tsx"

# Then independent implementation pieces:
Task: "Scoring in apps/server/src/services/scoring/index.ts"
Task: "Exercise selection in apps/server/src/services/sessions/select.ts"
Task: "Speech service in apps/server/src/services/speech/whisper.ts"
Task: "Exercise components in apps/web/src/components/exercises/"
```

## Parallel Example: User Story 4

```bash
Task: "Unit tests in apps/server/tests/unit/review.test.ts"
Task: "Unit tests in apps/server/tests/unit/level-up.test.ts"
Task: "Integration tests in apps/server/tests/integration/data.test.ts"
Task: "ReviewItem model in apps/server/src/models/review-item.ts"
Task: "Progress screen in apps/web/src/screens/Progress.tsx"
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Phase 1: Setup
2. Phase 2: Foundational
3. Phase 3: US1
4. **STOP and VALIDATE**: quickstart V1–V4 and V14 with the sample content
5. Demo the MVP

### Incremental Delivery

1. Setup + Foundational → app starts securely with content
2. + US1 → practice with score (MVP)
3. + US2 → placement test
4. + US3 → local AI explanations
5. + US4 → history, review and data control
6. Polish → offline, accessibility, performance and packaging checks

The full Spanish content (≥ 1,200 exercises, R9) is a separate content workstream that can run
in parallel from the end of Phase 2, using `content:validate`, `content:audio` and `stats.ts`.

---

## Notes

- [P] tasks = different files, no dependencies on incomplete tasks
- Every constrained field in data-model.md is cited as `Entity.field` in the task that
  implements it
- Verify tests fail before implementing; never commit with failing tests
- Stop at any checkpoint to validate a story on its own
