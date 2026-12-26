# Data Model: Multilingual Learning Core

**Feature**: [spec.md](./spec.md) | **Plan**: [plan.md](./plan.md) | **Date**: 2026-12-23

The data is stored in MongoDB collections (via Mongoose). **Content** collections are rebuilt
from the content files ([contracts/content-format.md](./contracts/content-format.md)) and are
never edited by the app. **Learner** collections hold the learner's own data. Only learner
collections are included in export and delete (FR-024).

Common types:

- `CourseId`: string `"<source>-<target>"`, e.g. `"nl-es"`.
- `Level`: one of `A1 | A2 | B1 | B2 | C1 | C2` (ordered).
- `Skill`: one of `reading | writing | listening | speaking`.
- `Result`: one of `correct | almost | incorrect | skipped`.
- All text is UTF-8 and stored NFC-normalised.

## Content collections

### Course

| Field | Type | Rules |
|---|---|---|
| `_id` | CourseId | unique |
| `sourceLang`, `targetLang` | BCP-47 code | `sourceLang` is `nl` for all current courses |
| `name` | string | Dutch display name, e.g. "Spaans" |
| `scriptDirection` | `ltr \| rtl` | default `ltr` |
| `levels` | Level[] | levels that have content; drives FR-001 visibility |
| `contentVersion` | string | from `manifest.json`; triggers re-import when it changes |
| `speechLanguage` | string | code passed to the speech recogniser, e.g. `es` |
| `numberWords` | string[][] | item n: the ways to say n; digits in recognised speech are read as these words (default empty) |

### Exercise

| Field | Type | Rules |
|---|---|---|
| `_id` | string | stable content id, e.g. `nl-es.A1.w.0042` |
| `courseId` | CourseId | must exist |
| `level` | Level | |
| `skill` | Skill | exactly one (FR-007) |
| `type` | `multiple-choice \| text-answer \| translate \| dictation \| speak` | allowed types per skill: reading → multiple-choice/text-answer; writing → translate/text-answer; listening → multiple-choice/dictation; speaking → speak |
| `instruction` | string (nl) | what the learner must do |
| `prompt` | `{ text?: string, audio?: string, passage?: string }` | at least one of `text`/`audio`; listening and speaking MUST have `audio` (FR-011) |
| `choices` | string[] | required for multiple-choice, 2–6 items |
| `answers` | string[] | ≥ 1; first entry is the expected answer shown in feedback |
| `acceptAlso` | string[] | accepted alternatives, shown as "also acceptable" |
| `readingAid` | string | optional (e.g. kana/romanisation); shown at A1–A2 only |
| `grammarTags` | string[] | e.g. `ser-estar`, `gender-agreement`; used in explanations and progress |
| `transcript` | string | required when `prompt.audio` exists; shown after answering (accessibility) |
| `placement` | boolean | true if the item may be used in placement tests |

Index: `{ courseId, level, skill }`, `{ courseId, placement, level }`.

## Learner collections

### LearnerProfile (one document)

| Field | Type | Rules |
|---|---|---|
| `_id` | `"me"` | single learner per installation (spec assumption) |
| `uiLanguage` | `"nl"` | |
| `activeCourseId` | CourseId \| null | |
| `courses` | `{ courseId, currentLevel: Level \| null, startedAt }[]` | one entry per started course (FR-004) |
| `keepRecordings` | boolean | default `false` (FR-010) |
| `setupSeen` | boolean | default `false`; set once the first-run setup screen was left, so it is shown only once (research R12) |
| `features` | `{ explanations: on \| off \| unavailable, speech: on \| off \| unavailable }` | set from hardware/model checks |
| `createdAt` | date | |

### Session

| Field | Type | Rules |
|---|---|---|
| `_id` | ObjectId | |
| `courseId`, `level` | CourseId, Level | |
| `status` | `in-progress \| completed \| abandoned` | see state transitions |
| `exerciseIds` | string[] | 10–20 items, fewer only when the level has fewer available exercises (spec edge case); no duplicates in one session (FR-006) |
| `reviewExerciseIds` | string[] | subset of `exerciseIds` that are due review items (≤ 30%) |
| `attempts` | AnswerAttempt[] | embedded, in order |
| `score` | `{ overall: %, perSkill: { [Skill]: % \| null } }` | set on completion (FR-019) |
| `reviewAccuracy` | % \| null | share of review items answered correctly (SC-006) |
| `levelUpSuggested` | boolean | set on completion (FR-023) |
| `startedAt`, `completedAt` | date | |

Index: `{ courseId, completedAt }`.

### AnswerAttempt (embedded in Session)

| Field | Type | Rules |
|---|---|---|
| `exerciseId` | string | |
| `skill` | Skill | copied for fast aggregation |
| `response` | string | text typed, choice chosen, or text recognised from speech |
| `speechConfidence` | number 0–1 | speaking only |
| `tries` | 1–3 | speaking retries on uncertain recognition |
| `result` | Result | |
| `points` | 0 \| 5 \| 10 | correct 10, almost 5, incorrect/skipped 0 |
| `diff` | `{ category, positions[] }` | from the checker (research R6) |
| `explanation` | `{ text, model, createdAt } \| null` | stored once requested (US3) |
| `answeredAt` | date | |

### PlacementTest

| Field | Type | Rules |
|---|---|---|
| `_id` | ObjectId | |
| `courseId` | CourseId | |
| `status` | `in-progress \| completed \| abandoned` | |
| `blocks` | `{ level, exerciseIds[], attempts: AnswerAttempt[] }[]` | max 8 blocks (research R8) |
| `currentLevel` | Level | level of the block in progress |
| `recommendedLevel` | Level \| null | set on completion |
| `perSkill` | `{ [Skill]: % }` | |
| `chosenLevel` | Level \| null | what the learner accepted or picked (FR-014) |
| `startedAt`, `completedAt`, `elapsedMs` | date, date, number | `elapsedMs` is informational only; no time limit is enforced (FR-013) |

Older placement tests are kept for history (US2 scenario 4).

### ReviewItem

> **Changed in 002**: the key is `{ courseId, kind, itemId }` instead of `{ courseId, exerciseId }`.
> `kind` is `exercise` or `vocabulary`; for exercises `itemId` is the former `exerciseId` (migrated
> when the app starts). See [002 data-model.md](../002-course-chapters/data-model.md#reviewitem-changed).

| Field | Type | Rules |
|---|---|---|
| `_id` | ObjectId | |
| `courseId`, `exerciseId` | CourseId, string | unique together |
| `fsrs` | FSRS card state (`due`, `stability`, `difficulty`, `reps`, `lapses`, `state`, `lastReview`) | from `ts-fsrs` (research R7) |
| `history` | `{ at, result }[]` | |
| `explained` | boolean | true if the learner read an explanation for the mistake that created or last lapsed this item; used for SC-010 |

Index: `{ courseId, 'fsrs.due' }`.

## State transitions

**Session**: `in-progress` → `completed` (last exercise answered) · `in-progress` → `abandoned`
(learner discards) · an `in-progress` session stays resumable after app restart or course switch
(spec edge cases). Only one `in-progress` session per course.

**PlacementTest**: `in-progress` → `completed` (stop rule met) · `in-progress` → `abandoned`
(learner restarts). On completion, `chosenLevel` becomes `LearnerProfile.courses[].currentLevel`
once the learner confirms.

**ReviewItem**: created on first `incorrect`/`almost` result; every later attempt updates `fsrs`
via the rating mapping in research R7. Items are never deleted except by "delete all data".

**Level suggestion**: after a completed session, if the last 5 completed sessions at the
current level have mean `score.overall` ≥ 80%, set `levelUpSuggested = true`. Changing level
only happens when the learner accepts.

## Derived views (not stored)

- **Progress overview** (FR-021): per course, aggregated from `Session` and `PlacementTest`:
  current level, overall score per session over time, mean per-skill score over the last 10
  sessions, weakest `grammarTags` by error rate, and the first-review accuracy of explained
  mistakes (SC-010).
- **Export** (FR-024): JSON file with `LearnerProfile`, all `Session`, `PlacementTest` and
  `ReviewItem` documents, plus the format version.
