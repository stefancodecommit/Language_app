---

description: "Task list for 002-course-chapters"
---

# Tasks: Structured courses with chapters

**Input**: Design documents from `/specs/002-course-chapters/`

**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md),
[data-model.md](./data-model.md), [contracts/](./contracts/), [quickstart.md](./quickstart.md)

**Tests**: REQUIRED. Constitution principle II (Test-First, non-negotiable) applies: every test
task MUST be written and seen failing before the implementation tasks that follow it. All 001
test suites keep passing.

**Organization**: Tasks are grouped by user story so each story can be implemented and tested
on its own. Writing the Spanish A1 content is its own phase (Phase 8), after the tools of US5.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies on incomplete tasks)
- **[Story]**: Which user story this task belongs to (US1–US5)
- Paths follow the 001 npm-workspaces layout: `apps/desktop`, `apps/server`, `apps/web`,
  `packages/shared`, `content/`, `tools/`, `e2e/`
- Research decisions are cited as C1–C12 ([research.md](./research.md)); API shapes are in
  [contracts/local-api.md](./contracts/local-api.md); the content format is in
  [contracts/content-format.md](./contracts/content-format.md)

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Content files and scripts the rest of the feature uses

- [X] T001 Create `content/nl-es/targets.json` with the spec's FR-021 targets for all six levels (data-model.md Course.targets) and `content/nl-es/lexicon.json` with the basic Spanish word list (articles, pronouns, prepositions, numbers 0–100, common forms of ser/estar/tener/ir/haber) per C3
- [X] T002 [P] Add the npm scripts `content:new-chapter` and update `content:stats` to read `targets.json` in the root `package.json`; create the folder `content/nl-es/A1/`
- [X] T003 [P] Add `LANGAPP_INCLUDE_CONCEPT=1` to the development launch (`apps/desktop/src/main.ts` when not packaged, and the e2e fixture `e2e/fixtures/app.ts`) per C5; add it to the list of switches removed in an installed app

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Content format 2, import, chapter storage and review-item migration — needed by every story

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

- [X] T004 [P] Write failing tests in `packages/shared/tests/content-schema-v2.test.ts` for the chapter file schema: a valid chapter (contracts/content-format.md example) passes; each of rules 8–12 fails with the rule-7 error format; lesson blocks `p`, `list`, `table`, `example`, `tip`; allowed licences only
- [X] T005 Implement the format-2 schema in `packages/shared/src/content/schema.ts` (export `ChapterFileSchema`, `LessonBlock`, `VocabularyItemSchema`, `SourceSchema`, `TargetsSchema`) covering data-model.md Chapter._id, Chapter.courseId, Chapter.level, Chapter.number, Chapter.title, Chapter.goal, Chapter.cefr, Chapter.curriculum, Chapter.lesson.grammar, Chapter.lesson.vocabulary, Chapter.lesson.text, Chapter.review, Chapter.sources; VocabularyItem.id, VocabularyItem.term, VocabularyItem.partOfSpeech, VocabularyItem.gender, VocabularyItem.meaning, VocabularyItem.example, VocabularyItem.audio, VocabularyItem.forms, VocabularyItem.sourceId; Source.id, Source.name, Source.author, Source.url, Source.licence; Exercise._id (format-2 id pattern), Exercise.chapterId, Exercise.sourceId; and regenerate `content/schema.json` with `npm run content:schema`
- [X] T006 [P] Write failing tests in `packages/shared/tests/content-folder-v2.test.ts` with fixture courses in `apps/server/tests/fixtures/content-v2/` (a course with two A1 chapters and a format-1 `B1.json`): a level folder is read as chapters, a level file as format 1; a chapter with an error is skipped with its errors while the other chapter and level stay valid (rule 14); concept chapters are dropped unless `includeConcept` is set (rule 15)
- [X] T007 Implement chapter folders in `packages/shared/src/content/folder.ts`: read `manifest.json` (data-model.md Course.formatVersion, Course.chapterLevels), level folders and level files, apply rules 8–15, return chapters, exercises, warnings and errors
- [X] T008 [P] Write failing integration tests in `apps/server/tests/integration/content-import-v2.test.ts`: format 1 and 2 import side by side; exercises get their chapter; concept filter via `LANGAPP_INCLUDE_CONCEPT`; re-import keeps learner data; existing ReviewItems are migrated to `kind: "exercise"` and `itemId = exerciseId` once
- [X] T009 Implement the Chapter model in `apps/server/src/models/chapter.ts` (data-model.md Chapter.*, with index `{ courseId, level, number }`; Chapter.concept derived from Chapter.review) and add Exercise.chapterId and Exercise.sourceId (data-model.md) to `apps/server/src/models/exercise.ts`; add Course.formatVersion, Course.chapterLevels and Course.targets (data-model.md) to `apps/server/src/models/course.ts`
- [X] T010 Extend `apps/server/src/models/review-item.ts` with ReviewItem.kind, ReviewItem.itemId and ReviewItem.chapterId (data-model.md), replacing the unique index `{courseId, exerciseId}` with `{courseId, kind, itemId}`; update `apps/server/src/services/review/index.ts` callers to use `kind: "exercise"`
- [X] T011 Update the importer in `apps/server/src/services/content/import.ts` to import format 1 and 2 with the concept filter (C5), store chapters, report warnings in `/system/status`, and run the one-time review-item migration (C9)
- [X] T012 Update `tools/content/validate.ts` (and `tools/content/validate.test.ts` first) to validate format 2 and print warnings separately from errors (exit code 1 only for errors)
- [X] T013 Create one development chapter `content/nl-es/A1/01-kennismaken.json` (concept, all lesson parts, ≥ 4 exercises per skill) so the app and e2e tests have a real chapter; generate its audio with `npm run content:audio` (extended in T065; until then use a temporary manual Piper run) and confirm `npm run content:validate` reports 0 errors

**Checkpoint**: Format 2 imports next to format 1; chapters are stored; all 001 tests still pass

---

## Phase 3: User Story 1 - Learn a chapter: first the lesson, then the exercises (Priority: P1) 🎯 MVP

**Goal**: Open a chapter, go through grammar, vocabulary and text, then practise the chapter's exercises and finish it

**Independent Test**: Open the first A1 chapter in a fresh install, read the grammar, play three words and the dialogue, do the exercises with ≥ 70%; the chapter is finished and only its own words and grammar were used (quickstart W1–W3)

### Tests for User Story 1 ⚠️ (write first, must fail)

- [X] T014 [P] [US1] Write unit tests in `apps/server/tests/unit/chapter-progress.test.ts` for the progress rules: first open → in-progress; finished only with all three parts opened and best score ≥ 70; best score keeps the maximum; finished never reverts (data-model.md "State transitions")
- [X] T015 [P] [US1] Write integration tests in `apps/server/tests/integration/chapters.test.ts`: `GET /chapters/:id` returns the lesson and progress and never exercise answers; `POST /chapters/:id/parts/:part/opened` records the part; `POST /chapters/:id/sessions` starts a chapter session of up to 20 exercises from that chapter covering four skills, preferring unseen exercises on a repeat; completing it returns the `chapter` block of the summary and marks the chapter finished at ≥ 70% with all parts opened; unknown chapter → 404
- [X] T016 [P] [US1] Write contract tests in `apps/server/tests/contract/chapters.contract.test.ts` for `ChapterView`, `ChapterProgressView` and the extended `SessionSummary` against the shared schemas
- [X] T017 [P] [US1] Write component tests in `apps/web/tests/lesson.test.tsx`: `{{…}}` renders with `lang="es"` and the course direction, never as HTML; tables and lists are real tables and lists; each word has an audio button with an accessible name; the text shows speaker names, plays audio and toggles the Dutch translation with a switch; tabs work with arrow keys; no axe violations
- [X] T018 [P] [US1] Write the end-to-end test `e2e/us1-chapter.spec.ts` covering US1 acceptance scenarios 1–5 and quickstart W1–W3 on the development chapter

### Implementation for User Story 1

- [X] T019 [P] [US1] Define `ChapterView`, `ChapterProgressView`, `ChapterSummary`, `LessonBlock` views and the extended `SessionSummary.chapter` in `packages/shared/src/api/chapters.ts` and `packages/shared/src/api/sessions.ts` per contracts/local-api.md
- [X] T020 [P] [US1] Implement the ChapterProgress model in `apps/server/src/models/chapter-progress.ts` (data-model.md ChapterProgress.courseId, ChapterProgress.chapterId, ChapterProgress.status, ChapterProgress.partsOpened, ChapterProgress.bestScore, ChapterProgress.sessions, ChapterProgress.skippedByPlacement, ChapterProgress.startedAt, ChapterProgress.finishedAt; unique `{courseId, chapterId}`, index `{courseId, status}`)
- [X] T021 [US1] Implement the chapter service in `apps/server/src/services/chapters/index.ts`: chapter view, parts opened, progress rules (FR-010: one chapter round of up to 20 exercises at ≥ 70%), previous/next chapter
- [X] T022 [US1] Extend the session model and service for chapter sessions: Session.kind and Session.chapterId (data-model.md) in `apps/server/src/models/session.ts`; selection from the chapter (C8) and the summary's chapter block in `apps/server/src/services/sessions/index.ts`; update ChapterProgress on completion
- [X] T023 [US1] Implement the routes in `apps/server/src/routes/chapters.ts` per contracts/local-api.md "Course structure and chapters" (chapter, parts opened, chapter session)
- [X] T024 [P] [US1] Implement `apps/web/src/components/LessonBlocks.tsx` (structured blocks and `{{…}}` language marking, C2), `apps/web/src/components/VocabularyList.tsx` and `apps/web/src/components/LessonText.tsx`
- [X] T025 [US1] Implement the Chapter screen in `apps/web/src/screens/Chapter.tsx` with React Aria Tabs (Uitleg, Woorden, Tekst, Oefenen), marking each part opened when its tab is shown, and starting the chapter session from Oefenen; show the chapter result in `apps/web/src/screens/Summary.tsx`
- [X] T026 [US1] Add US1 strings to `apps/web/src/i18n/nl.json` and run `npm test` and `e2e/us1-chapter.spec.ts` until they pass

**Checkpoint**: One chapter can be learned and finished — the MVP of this feature

---

## Phase 4: User Story 2 - Follow the course and see where you are (Priority: P2)

**Goal**: A course overview with all levels and chapters, statuses and the next step; level-up when a level's chapters are done

**Independent Test**: Finish chapter 1 and start chapter 2 of A1, open the overview: chapter 1 finished, chapter 2 in progress and next; a later chapter opens with a note (quickstart W4–W5)

### Tests for User Story 2 ⚠️ (write first, must fail)

- [X] T027 [P] [US2] Write unit tests in `apps/server/tests/unit/next-step.test.ts`: next step is the first chapter not finished or skipped in level and number order; chapters inserted later do not change it for finished ones (stable ids); level-up when every chapter of the current level is finished or skipped (FR-011), never past C2, and the 001 rule only for levels without chapters
- [X] T028 [P] [US2] Write integration tests in `apps/server/tests/integration/course-overview.test.ts`: `GET /courses/:courseId/chapters` lists levels with chapters, statuses, finished counts and `nextChapterId`; levels without chapters are `available: false`; progress survives a restart and a content re-import with a renumbered chapter; export contains `chapterProgress` and delete removes it (FR-012)
- [X] T029 [P] [US2] Write component tests in `apps/web/tests/course-overview.test.tsx`: statuses as text and icon (not colour only), next step highlighted and focusable, "nog niet beschikbaar" levels, the note when opening a later chapter, the "Verder met hoofdstuk …" action on the home screen; no axe violations
- [X] T030 [P] [US2] Write the end-to-end test `e2e/us2-overview.spec.ts` covering US2 acceptance scenarios 1–5 and quickstart W4–W5

### Implementation for User Story 2

- [X] T031 [P] [US2] Define `CourseOverview` in `packages/shared/src/api/chapters.ts` per contracts/local-api.md
- [X] T032 [US2] Implement the overview and next-step logic in `apps/server/src/services/chapters/overview.ts` and `GET /courses/:courseId/chapters` in `apps/server/src/routes/chapters.ts`
- [X] T033 [US2] Apply the chapter level-up rule (FR-011) in `apps/server/src/services/sessions/index.ts` on completion, keeping `apps/server/src/services/progress/level-up.ts` for levels without chapters
- [X] T034 [US2] Include ChapterProgress in export and delete in `apps/server/src/services/data/index.ts` and `DataExport` in `packages/shared/src/api/progress.ts`
- [X] T035 [P] [US2] Implement the course overview screen in `apps/web/src/screens/CourseOverview.tsx` and route `/courses/:courseId`; add "Verder met hoofdstuk …", "Gemengd oefenen" and "Cursusoverzicht" to `apps/web/src/screens/CourseSelect.tsx`; the later-chapter note in `apps/web/src/screens/Chapter.tsx`
- [X] T036 [US2] Add US2 strings to `apps/web/src/i18n/nl.json` and run `npm test` and `e2e/us2-overview.spec.ts` until they pass

**Checkpoint**: US1 and US2 work; the learner sees and follows the path

---

## Phase 5: User Story 3 - Keep everything learned alive (Priority: P3)

**Goal**: Mixed sessions draw only from opened chapters; studied words become FSRS review items shown as recall exercises

**Independent Test**: Study A1 chapters 1–2 only, start a mixed session on a later simulated day: all exercises from chapters 1–2, due words appear as recall exercises (quickstart W6)

### Tests for User Story 3 ⚠️ (write first, must fail)

- [X] T037 [P] [US3] Write unit tests in `apps/server/tests/unit/mixed-select.test.ts`: only exercises of opened chapters; at least half from the two most recently opened chapters; 001 behaviour without opened chapters; review share stays ≤ 30%
- [X] T038 [P] [US3] Write unit tests in `apps/server/tests/unit/recall.test.ts`: a vocabulary item becomes a recall exercise "Wat is het Spaans voor …?"; the full term is correct; a noun without its article is almost; other answers incorrect; the exercise view has `type: "recall"` and `isReview: true`
- [X] T039 [P] [US3] Write integration tests in `apps/server/tests/integration/vocabulary-review.test.ts` with a controllable clock: opening a chapter's vocabulary creates one card per word, first due one day later (C9); due words fill review slots with due mistakes, most overdue first, only from opened chapters; recall answers update the card with the 001 rating mapping; opening again creates no duplicates
- [X] T040 [P] [US3] Write component tests in `apps/web/tests/recall.test.tsx` for the recall exercise (keyboard, accessible name, "Herhaling" mark, Spanish input with `lang`) and the end-to-end test `e2e/us3-mixed-review.spec.ts` covering US3 acceptance scenarios 1–3 and quickstart W6
- [X] T041 [P] [US3] Write integration tests in `apps/server/tests/integration/vocabulary-accuracy.test.ts` with a controllable clock: `GET /courses/:courseId/progress` returns `vocabularyFirstReviewAccuracy` = share of vocabulary review items whose first review was correct (SC-004, data-model.md "Derived views"), also per chapter; `null` without reviews; mistake items do not count

### Implementation for User Story 3

- [X] T042 [US3] Implement vocabulary cards in `apps/server/src/services/review/index.ts` (ReviewItem.kind `vocabulary`, ReviewItem.itemId = VocabularyItem.id, ReviewItem.chapterId, first due +1 day per data-model.md) and call it from the vocabulary "parts opened" path in `apps/server/src/services/chapters/index.ts`
- [X] T043 [US3] Implement recall exercises (generate the view, check the answer with the 001 checker, article rule) in `apps/server/src/services/review/recall.ts` and accept them in the session answer path in `apps/server/src/services/sessions/index.ts`; add `"recall"` to the exercise view type in `packages/shared/src/api/sessions.ts`
- [X] T044 [US3] Implement mixed selection from opened chapters (FR-013, FR-015) in `apps/server/src/services/sessions/select.ts` and its provider in `apps/server/src/services/sessions/index.ts`
- [X] T045 [P] [US3] Implement the recall exercise component in `apps/web/src/components/exercises/Recall.tsx` and register it in `apps/web/src/components/exercises/Exercise.tsx`
- [X] T046 [US3] Pass the chapter's grammar title to the explanation prompt as context in `apps/server/src/services/explain/prompt.ts` (spec assumption; unit test first in `apps/server/tests/unit/explain-prompt.test.ts`)
- [X] T047 [US3] Add `vocabularyFirstReviewAccuracy` to `CourseProgress` in `packages/shared/src/api/progress.ts`, compute it from vocabulary ReviewItem history in `apps/server/src/services/progress/index.ts`, and show it on `apps/web/src/screens/Progress.tsx`
- [X] T048 [US3] Add US3 strings to `apps/web/src/i18n/nl.json` and run `npm test` and `e2e/us3-mixed-review.spec.ts` until they pass

**Checkpoint**: US1–US3 work; earlier chapters stay alive

---

## Phase 6: User Story 4 - Start at the right chapter (Priority: P4)

**Goal**: The placement test adds a chapter-probe block and recommends a starting chapter; earlier chapters become "skipped"

**Independent Test**: Right on everything up to a chapter, wrong after: the recommended start is the first missed chapter; earlier chapters show as skipped (quickstart W7)

### Tests for User Story 4 ⚠️ (write first, must fail)

- [X] T049 [P] [US4] Write unit tests in `apps/server/tests/unit/placement-probe.test.ts`: a probe block with one placement item per chapter of the recommended level in chapter order (≤ 10, skills rotating); starting chapter = first chapter whose probe item is not correct; all correct → first chapter of the next level (last chapter at C2); 8 level blocks → no probe, chapter 1; levels without chapters → no probe (C10)
- [X] T050 [P] [US4] Write integration tests in `apps/server/tests/integration/placement-chapter.test.ts`: the result has `recommendedChapterId`; `POST /placement/:id/choice` with `chapterId` marks earlier chapters `skipped` (not finished) with the test's id and sets the next step; choosing another chapter works; a skipped chapter can still be finished
- [X] T051 [P] [US4] Write component tests in `apps/web/tests/placement-chapter.test.tsx` (result shows level and starting chapter, accept or choose another chapter, skipped status in the overview) and the end-to-end test `e2e/us4-placement-chapter.spec.ts` covering US4 scenarios 1–3 and quickstart W7

### Implementation for User Story 4

- [X] T052 [US4] Add PlacementTest.blocks[].kind, PlacementTest.recommendedChapterId and PlacementTest.chosenChapterId (data-model.md) to `apps/server/src/models/placement-test.ts` and the shared placement schemas in `packages/shared/src/api/placement.ts`
- [X] T053 [US4] Implement the chapter probe and starting chapter in `apps/server/src/services/placement/engine.ts` and `apps/server/src/services/placement/index.ts`
- [X] T054 [US4] Mark skipped chapters on choice (ChapterProgress.status `skipped`, ChapterProgress.skippedByPlacement per data-model.md) in `apps/server/src/services/placement/index.ts` via the chapter service
- [X] T055 [US4] Show the starting chapter and a chapter picker in `apps/web/src/screens/PlacementResult.tsx`; add US4 strings to `apps/web/src/i18n/nl.json`; run `npm test` and `e2e/us4-placement-chapter.spec.ts` until they pass

**Checkpoint**: US1–US4 work

---

## Phase 7: User Story 5 - Write and check course content at scale (Priority: P5)

**Goal**: Validator, known-words check, statistics against targets, review gating, sources and the "Bronnen" screen, lesson audio

**Independent Test**: A chapter with a missing word audio and an NC-licensed source is reported with file, chapter and item and not shown; statistics count it as concept (quickstart W8–W10)

### Tests for User Story 5 ⚠️ (write first, must fail)

- [X] T056 [P] [US5] Write unit tests in `packages/shared/tests/known-words.test.ts`: tokenising Spanish (punctuation, ¿¡, accents, apostrophes, numbers); a word is known through VocabularyItem.forms of this or an earlier chapter, `lexicon.json`, names, or the text's glossary; unknown words are warnings with chapter and item (C3)
- [X] T057 [P] [US5] Write tests in `tools/content/stats.test.ts` for targets per level from `targets.json` (data-model.md Course.targets): chapters, words per chapter, exercises per chapter, skill shares (C1–C2 speaking 10%), reviewed count, unknown-word warnings; exit 1 only for levels marked in release
- [X] T058 [P] [US5] Write tests in `tools/content/new-chapter.test.ts`: `content:new-chapter -- A1 familie` creates `A1/<nn>-familie.json` with the next number, a valid concept skeleton and placeholders the validator reports
- [X] T059 [P] [US5] Write tests in `tools/content/generate-audio.test.ts` (extend) for lesson audio jobs: words, word examples, grammar examples, texts; dialogue lines with a voice per speaker; existing files skipped
- [X] T060 [P] [US5] Write integration tests in `apps/server/tests/integration/sources.test.ts` for `GET /courses/:courseId/sources` (content sources with licences and chapters, plus software, voice and model licences) and component tests in `apps/web/tests/sources.test.tsx` for the "Bronnen" screen (no axe violations)
- [X] T061 [P] [US5] Write the end-to-end test `e2e/us5-content.spec.ts` covering US5 scenarios 1–4 and quickstart W8–W10 with a temporary content folder

### Implementation for User Story 5

- [X] T062 [US5] Implement the known-words check in `packages/shared/src/content/known-words.ts` and report its warnings from `packages/shared/src/content/folder.ts`
- [X] T063 [P] [US5] Rewrite `tools/content/stats.ts` for chapters and `targets.json` (C4), keeping format-1 levels in the report
- [X] T064 [P] [US5] Implement `tools/content/new-chapter.ts` (C12)
- [X] T065 [P] [US5] Extend `tools/content/generate-audio.ts` and `tools/content/tts_batch.py` for lesson audio and dialogue voices (C7); record the voices' licences in `content/nl-es/voices.json`
- [X] T066 [US5] Implement `GET /courses/:courseId/sources` in `apps/server/src/routes/sources.ts` (data-model.md Source.name, Source.author, Source.url, Source.licence) with software, voice and model licences from a bundled list in `apps/server/src/config/licences.json`
- [X] T067 [P] [US5] Implement the "Bronnen" screen in `apps/web/src/screens/Sources.tsx`, link it from the course overview and the settings screen; add US5 strings to `apps/web/src/i18n/nl.json`
- [X] T068 [US5] Show the "Concept" mark on concept chapters (data-model.md Chapter.concept) in `apps/web/src/screens/CourseOverview.tsx` and `apps/web/src/screens/Chapter.tsx`; make `npm run package:linux` fail when a chapter of a level marked in release in `targets.json` is not reviewed
- [X] T069 [US5] Run `npm test` and `e2e/us5-content.spec.ts` until they pass

**Checkpoint**: All five stories work; content can be written and checked at scale

---

## Phase 8: Spanish A1 content (SC-002)

**Purpose**: All of Spanish A1 as reviewed chapters following the Plan Curricular A1 inventories (C12). Each chapter: ≥ 30 words with forms, ≥ 40 exercises (≥ 20% per skill, ≥ 1 placement item), grammar ≤ ~400 words, a text or dialogue, audio, sources. Each task ends with `npm run content:audio`, `npm run content:validate` (0 errors) and `npm run content:stats` for that chapter.

- [X] T070 [P] Complete chapter 1 `content/nl-es/A1/01-kennismaken.json` (greetings, ser, names, nationalities, numbers 0–10) to the targets
- [X] T071 [P] Write chapter 2 `content/nl-es/A1/02-getallen-en-tijd.json` (numbers to 100, days, time, ¿qué hora es?)
- [X] T072 [P] Write chapter 3 `content/nl-es/A1/03-familie.json` (family, tener, possessives, age)
- [X] T073 [P] Write chapter 4 `content/nl-es/A1/04-wonen.json` (home, rooms, hay, estar for location, prepositions of place)
- [X] T074 [P] Write chapter 5 `content/nl-es/A1/05-eten-en-drinken.json` (food, drinks, ordering, querer, gustar with nouns)
- [X] T075 [P] Write chapter 6 `content/nl-es/A1/06-dagelijks-leven.json` (daily routine, regular -ar/-er/-ir verbs, reflexive verbs, frequency)
- [X] T076 [P] Write chapter 7 `content/nl-es/A1/07-de-stad.json` (places in town, directions, ir a + place, imperative of common verbs)
- [X] T077 [P] Write chapter 8 `content/nl-es/A1/08-winkelen.json` (shops, clothes, colours, prices, demonstratives)
- [X] T078 [P] Write chapter 9 `content/nl-es/A1/09-vrije-tijd.json` (hobbies, sports, gustar with verbs, también/tampoco)
- [X] T079 [P] Write chapter 10 `content/nl-es/A1/10-reizen.json` (transport, weather, ir a + infinitive for plans, tickets)
- [X] T080 Remove the 001 sample level file `content/nl-es/A1.json` and its audio, keep A2–C2 sample files; run `npm test` and all e2e tests and update tests that relied on the sample A1 content
- [ ] T081 Review: a fluent Spanish speaker reviews A1 chapters 1–10 (arranged by the project owner), including that the grammar used in texts and exercises was introduced in this or an earlier chapter (FR-019) and resolving the validator's unknown-word warnings (FR-007); apply corrections and set each chapter's data-model.md Chapter.review to `reviewed` with reviewer and date
- [X] T081a AI check of A1 chapters 1–10 for personal use (FR-022, changed 2026-12-26): status `ai-checked` in the schema, importer, API, UI and tools; corrections applied; T081 stays open and is needed before the app is shared with others
- [ ] T082 Release gate for SC-002: `npm run content:validate` 0 errors, `npm run content:stats` meets all A1 targets with 10/10 reviewed; record the numbers in `specs/002-course-chapters/validation.md`

## Phase 8b: Spanish A2 content (after this feature's release)

**Purpose**: Spanish A2 as twelve chapters with the same targets as A1. Chapters stay `concept` (installed apps keep the A2 samples) until all twelve are written and AI-checked.

- [X] T090 Write chapter 1 `content/nl-es/A2/01-wat-heb-je-gedaan.json` (pretérito perfecto, ya / todavía no)
- [X] T091 Write chapter 2 `content/nl-es/A2/02-mijn-weekend.json` (pretérito indefinido: regular, ir, ser)
- [ ] T092 Write chapter 3 `content/nl-es/A2/03-terug-van-vakantie.json` (pretérito indefinido: irregular verbs)
- [ ] T093 Write chapter 4 `content/nl-es/A2/04-vroeger.json` (pretérito imperfecto)
- [ ] T094 Write chapter 5 `content/nl-es/A2/05-mensen-beschrijven.json` (comparatives, ser/estar)
- [ ] T095 Write chapter 6 `content/nl-es/A2/06-gezondheid.json` (doler, tener que, giving advice)
- [ ] T096 Write chapter 7 `content/nl-es/A2/07-koken-en-boodschappen.json` (direct object pronouns, quantities)
- [ ] T097 Write chapter 8 `content/nl-es/A2/08-werk-en-studie.json` (estar + gerundio, desde hace)
- [ ] T098 Write chapter 9 `content/nl-es/A2/09-afspreken.json` (poder, quedar, conmigo)
- [ ] T099 Write chapter 10 `content/nl-es/A2/10-huis-en-klusjes.json` (indirect object pronouns, instructions)
- [ ] T100 Write chapter 11 `content/nl-es/A2/11-natuur-en-plannen.json` (futuro simple)
- [ ] T101 Write chapter 12 `content/nl-es/A2/12-verhalen-vertellen.json` (the past tenses together)
- [ ] T102 AI check of A2 chapters 1–12, set `ai-checked`, remove `content/nl-es/A2.json` and its audio

---

## Phase 9: Polish & Cross-Cutting Concerns

- [X] T083 [P] Extend `e2e/a11y.spec.ts` with the course overview, every chapter tab, the recall exercise and the "Bronnen" screen (axe, keyboard, 200% zoom); verify the language of parts with a screen reader in the manual run
- [X] T084 [P] Extend `e2e/offline.spec.ts` with a chapter (all parts and its exercises) and a mixed session with vocabulary review
- [X] T085 [P] Measure chapter part opening and the import time of A1 with `tools/eval/perf.ts` and record them against SC-006 and the plan in `specs/002-course-chapters/perf-results.md`
- [X] T086 [P] Security check: `ChapterView` and the overview never contain exercise answers, accepted answers or transcripts before answering (contract test); lesson text is never rendered as HTML; update `specs/001-multilingual-learning-core/security-review.md` with the new endpoints
- [X] T087 [P] Update `README.md`, `specs/001-multilingual-learning-core/contracts/content-format.md` (pointer to version 2) and the 001 data-model note on review-item keys
- [ ] T088 Run the SC-005 placement study: 10 learners whose level a Spanish teacher has assessed (with the chapter they should start at) take the placement test; record recommended versus teacher's chapter and the agreement (target: same or adjacent chapter for ≥ 8) in `specs/002-course-chapters/validation.md`
- [ ] T089 Run quickstart.md W1–W12 by hand on the installed app and record the results in `specs/002-course-chapters/validation.md`

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: no dependencies
- **Foundational (Phase 2)**: depends on Setup — BLOCKS all user stories
- **US1 (Phase 3)**: after Foundational — the MVP
- **US2 (Phase 4)**: after US1 (overview statuses come from chapter progress)
- **US3 (Phase 5)**: after US1 (vocabulary review starts when the vocabulary part is opened); independent of US2
- **US4 (Phase 6)**: after US1 and US2 (skipped chapters show in the overview)
- **US5 (Phase 7)**: after Foundational; independent of US1–US4 except T068 (overview and chapter screens)
- **Content (Phase 8)**: after US5 tools (T062–T065); chapters are independent of each other; T081 (human review) after all chapters; T082 last
- **Polish (Phase 9)**: after the stories it extends; T089 last

### Within Each User Story

- Tests first, seen failing (constitution II); shared schemas before services; services before routes; routes before screens; strings and test run last

### Parallel Opportunities

- Phase 2: T004, T006, T008 in parallel; then T005 → T007 → T011
- US1: T014–T018 in parallel; T019, T020, T024 in parallel
- US3 and US5 can run alongside US2 after US1
- Phase 8: the ten chapter tasks T070–T079 are independent of each other

---

## Parallel Example: User Story 1

```bash
# Tests together (all must fail first):
Task: "Unit tests for progress rules in apps/server/tests/unit/chapter-progress.test.ts"
Task: "Integration tests in apps/server/tests/integration/chapters.test.ts"
Task: "Component tests in apps/web/tests/lesson.test.tsx"
Task: "End-to-end test e2e/us1-chapter.spec.ts"

# Then independent implementation pieces:
Task: "Shared views in packages/shared/src/api/chapters.ts"
Task: "ChapterProgress model in apps/server/src/models/chapter-progress.ts"
Task: "LessonBlocks, VocabularyList and LessonText components in apps/web/src/components/"
```

## Parallel Example: Phase 8 (content)

```bash
Task: "Write chapter 3 content/nl-es/A1/03-familie.json"
Task: "Write chapter 4 content/nl-es/A1/04-wonen.json"
Task: "Write chapter 5 content/nl-es/A1/05-eten-en-drinken.json"
```

---

## Implementation Strategy

### MVP First (User Story 1 only)

1. Phase 1 Setup and Phase 2 Foundational (with one development chapter)
2. Phase 3 US1 → **stop and validate**: one chapter can be learned and finished (W1–W3)

### Incremental Delivery

1. US1 → a chapter can be learned
2. US2 → the course path is visible and followed
3. US3 → earlier chapters and words stay alive
4. US4 → non-beginners start at the right chapter
5. US5 → content tooling for writing at scale
6. Phase 8 → all of A1 written, reviewed and released (SC-002)

### Notes

- Content chapters are drafted with AI assistance in the repository and stay `concept` until the
  human review (T081); installed apps never show concept chapters (C5)
- Commit after each phase with all tests passing (constitution)
