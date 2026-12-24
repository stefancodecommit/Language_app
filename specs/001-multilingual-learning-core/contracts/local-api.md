# Contract: Local HTTP API (React UI ↔ Express server)

**Feature**: [../spec.md](../spec.md) | **Data model**: [../data-model.md](../data-model.md)

The API is only reachable on `http://127.0.0.1:<random port>/api/v1` (research R2). Request and
response bodies are JSON (UTF-8) unless stated. Shapes are defined as Zod schemas in
`packages/shared/src/api/` and used by both server and UI; contract tests check each endpoint
against them.

## Common rules

- Every request MUST send `Authorization: Bearer <session token>`; otherwise `401`.
- Requests with a `Host` other than `127.0.0.1:<port>` get `403`.
- Errors: `{ "error": { "code": string, "message": string (Dutch, shown to the learner) } }`.
  Codes: `unauthorized`, `forbidden`, `not_found`, `validation_failed`, `conflict`,
  `feature_unavailable`, `speech_uncertain`, `internal`.
- The client never sends correct answers; the server never sends `answers` / `acceptAlso` for an
  exercise before it has been answered.

## Courses and profile

| Method & path | Purpose | Response |
|---|---|---|
| `GET /courses` | Courses with installed content (FR-001) | `[{ id, name, levels[], scriptDirection }]` |
| `GET /profile` | Learner profile | `LearnerProfile` |
| `PATCH /profile` | Change `activeCourseId`, `keepRecordings`; set `setupSeen: true`; switch `features: { explanations?, speech?: "on" \| "off" }` (a feature that is `unavailable` cannot be switched → `409 conflict`) | `LearnerProfile` |
| `PUT /profile/courses/:courseId/level` | Set current level `{ level }` (start at A1, accept placement or level-up, or choose freely) | `LearnerProfile` |
| `GET /system/status` | Content import errors, feature availability (explanations, speech), model setup state | `{ contentErrors[], features, models }` |

## Practice sessions (US1)

| Method & path | Purpose | Response |
|---|---|---|
| `POST /courses/:courseId/sessions` | Start a session `{ level }`; returns the in-progress one if it exists | `SessionView`: `{ sessionId, courseId, level, exercises: ExerciseView[], attempts: AttemptFeedback[], resumedAt?: number }` (`resumedAt` = index of the next unanswered exercise, only when an existing session is returned) |
| `GET /sessions/:id` | Resume a session | `SessionView` |
| `POST /sessions/:id/answers` | Submit `{ exerciseId, response }` (text or choice) | `AttemptFeedback` |
| `POST /sessions/:id/answers/speech` | `multipart/form-data`: `exerciseId`, `audio` (16 kHz mono WAV) | `AttemptFeedback`, or `422 speech_uncertain` with `{ triesLeft }` |
| `POST /sessions/:id/skip` | Skip `{ exerciseId, reason: "no-microphone" \| "no-audio" \| "speech-unavailable" }` | `AttemptFeedback` (`result: skipped`) |
| `POST /sessions/:id/complete` | Finish the session | `SessionSummary` |
| `DELETE /sessions/:id` | Abandon an in-progress session | `204` |

`ExerciseView`: `{ id, skill, type, instruction, prompt, choices?, readingAid?, isReview }`
(no answers, no transcript).

`AttemptFeedback`: `{ exerciseId, result, points, response, expected, alsoAcceptable[], closest,
recognisedText?, diff, transcript?, explanationAvailable }` (`diff.positions` are word indices in
`closest`). Returned within 2 s (SC-003).

Errors: answering an exercise twice, or answering/abandoning a session that is no longer in
progress → `409 conflict`; completing with unanswered exercises → `409 conflict`; a spoken answer
while speech recognition is unavailable → `503 feature_unavailable`; an upload that is not WAV or
is over 2 MB → `400 validation_failed`.

**Course audio**: `GET /content/:courseId/audio/<level>/<file>.ogg` (outside `/api/v1`, no token,
Host check applies) serves the model audio read-only so the UI's `<audio>` element can play it.
`ExerciseView.prompt.audio` is relative to the course folder (`audio/A1/….ogg`). Nothing outside a
course's `audio` folder is served.

`SessionSummary`: `{ score: { overall, perSkill }, reviewAccuracy, levelUpSuggested,
nextLevel? }`.

## Explanations (US3)

| Method & path | Purpose | Response |
|---|---|---|
| `POST /sessions/:id/attempts/:index/explanation` | Ask for an explanation of an incorrect or almost-correct attempt | `text/event-stream`: `data: {"delta": "..."}` events, then `data: {"done": true}`; or `503 feature_unavailable` (FR-018) |

A stored explanation is returned from the database instead of generated again (as one `delta`).
Errors found before streaming starts use the normal error envelope: the attempt is not incorrect
or almost → `400 validation_failed`; unknown session or index → `404 not_found`; explanations
off, unavailable, or the model not installed → `503 feature_unavailable`. A failure during
generation sends `data: {"error": {"code", "message"}}` and ends the stream; nothing is stored.

## Placement tests (US2)

| Method & path | Purpose | Response |
|---|---|---|
| `POST /courses/:courseId/placement` | Start, or resume the in-progress test | `PlacementView` |
| `GET /placement/:id` | Current state (reload, resume) | `PlacementView` |
| `POST /placement/:id/answers` | Submit `{ exerciseId, response, activeMs? }` (text/choice) | `{ feedback: { result }, next }` |
| `POST /placement/:id/answers/speech` | Speaking answer (multipart: `exerciseId`, `audio`, `activeMs?`) | same, or `422 speech_uncertain` with `{ triesLeft }` |
| `POST /placement/:id/skip` | Skip `{ exerciseId, reason, activeMs? }` (as in sessions) | same |
| `POST /placement/:id/choice` | Accept the recommendation or pick another level `{ level }`; sets the course level and makes the course active (FR-014) | `PlacementResult` |
| `DELETE /placement/:id` | Abandon, to restart | `204` |
| `GET /courses/:courseId/placement` | Placement history | `{ results: PlacementResult[] (newest first), inProgress: { testId, blockNumber, answeredInBlock } \| null }` |

`PlacementView`: `{ testId, courseId, status: in-progress | completed, block: { number, level,
exercises: ExerciseView[] } | null, answeredInBlock, maxBlocks: 8, elapsedMs, resumed, result:
PlacementResult | null }`. `next` is `{ kind: "same-block" }`, `{ kind: "block", block }` or
`{ kind: "completed", result }`.

During placement, feedback only says right/wrong; no expected answer is shown, so the test is
not taught by itself. `PlacementResult`: `{ testId, recommendedLevel, perSkill, completedAt,
chosenLevel, elapsedMs }`. `activeMs` is the time spent on the item without pauses; it only feeds
the informational `elapsedMs` (no time limit, FR-013). Skipped items do not count. Choosing a
level before the test is completed → `409 conflict`.

## Progress and review (US4)

| Method & path | Purpose | Response |
|---|---|---|
| `GET /courses/:courseId/progress` | Progress overview (FR-021) | `{ courseId, currentLevel, sessions: [{ sessionId, completedAt, level, overall }] (oldest first), perSkill (mean of the last 10 sessions), weakTags: [{ tag, attempts, errorRate }] (worst first, at most 5), dueReviews, reviewItems, reviewAccuracy (SC-006), explainedReviewAccuracy (SC-010) }` |
| `GET /courses/:courseId/sessions?limit&before` | Session history (FR-020), newest first; `limit` 1–100 (default 20), `before` an ISO date for the next page | `(SessionSummary & { level, completedAt })[]` |

## Data control (FR-024)

| Method & path | Purpose | Response |
|---|---|---|
| `GET /data/export` | Download all learner data | `application/json` attachment `taal-app-gegevens-<date>.json`: `{ formatVersion: 1, exportedAt, app, profile, sessions[], placementTests[], reviewItems[] }`; never course content |
| `DELETE /data` | Delete all learner data; requires `{ "confirm": "VERWIJDER" }` | `204` |

## Model setup (research R12)

| Method & path | Purpose | Response |
|---|---|---|
| `GET /models` | Model status `{ id, purpose, sizeBytes, source, fallback?, state: missing \| downloading \| ready \| invalid, progress?, error? }[]` | list |
| `POST /models/:id/download` | Start the one-time download (opt-in) | `202` |
| `POST /models/:id/import` | Use a local file `{ path }` (chosen via the desktop file dialog) | `200` after checksum check |

These are the only endpoints that cause network traffic. They never send learner data.
