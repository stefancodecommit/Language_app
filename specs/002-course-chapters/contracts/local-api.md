# Contract: Local API changes (002)

Additions to the [001 local API](../../001-multilingual-learning-core/contracts/local-api.md).
Same rules: `127.0.0.1` only, `Authorization: Bearer <token>`, JSON, shared Zod schemas, error
envelope.

## Course structure and chapters

| Method & path | Purpose | Response |
|---|---|---|
| `GET /courses/:courseId/chapters` | Course overview (FR-008, FR-009) | `CourseOverview`: `{ courseId, levels: [{ level, available, chapters: ChapterSummary[], finished }], nextChapterId \| null }` |
| `GET /chapters/:chapterId` | A chapter with its lesson and the learner's progress | `ChapterView` |
| `POST /chapters/:chapterId/parts/:part/opened` | Mark `grammar`, `vocabulary` or `text` as opened; opening `vocabulary` creates the word review items (C9) | `ChapterProgressView` |
| `POST /chapters/:chapterId/sessions` | Start (or resume) a chapter session | `SessionView` (001) with `kind: "chapter"` |

`ChapterSummary`: `{ id, number, title, goal, status: "not-started" | "in-progress" | "finished" |
"skipped", bestScore, concept, aiChecked }`.

`ChapterView`: `{ id, courseId, level, number, title, goal, concept, aiChecked, lesson: { grammar, vocabulary,
text }, exerciseCount, progress: ChapterProgressView, previousChapterId, nextChapterId,
recommendedNext: boolean }` — the lesson as in the content file (no exercise answers).

`ChapterProgressView`: `{ status, partsOpened: { grammar, vocabulary, text }, bestScore,
sessions, finishedAt }`.

## Changed

| Endpoint | Change |
|---|---|
| `POST /courses/:courseId/sessions` (mixed) | Selection from opened chapters (FR-013, FR-015); review items may be vocabulary recall exercises (`ExerciseView.type: "recall"`, `isReview: true`) |
| `POST /sessions/:id/complete` | `SessionSummary` gains `chapter?: { chapterId, bestScore, finished, nextChapterId }` and, for chapter levels, `levelUpSuggested` follows FR-011 |
| `GET /placement/:id`, history, `PlacementResult` | add `recommendedChapterId`, `chosenChapterId`; a block has `kind: "level" \| "chapter-probe"` |
| `POST /placement/:id/choice` | body `{ level, chapterId? }`; marks earlier chapters `skipped` (FR-017); without `chapterId` the start is the level itself, so chapters of lower levels are skipped |
| `GET /data/export`, `DELETE /data` | include `chapterProgress` |
| `GET /courses/:courseId/progress` | `CourseProgress` gains `vocabularyFirstReviewAccuracy: % \| null` (SC-004) and `vocabularyByChapter: { chapterId, number, title, accuracy }[]` (reviewed chapters only) |

## Sources

| Method & path | Purpose | Response |
|---|---|---|
| `GET /courses/:courseId/sources` | "Bronnen" screen (FR-024) | `{ content: [{ name, author?, url, licence, chapters: string[] }], software: [{ kind: software\|voice\|model, name, author?, licence, url }] }` |

## Audio

Lesson audio is served by the existing read-only route `/content/:courseId/audio/...` (001).
