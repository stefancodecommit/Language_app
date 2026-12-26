# Feature Specification: Multilingual Learning Core

**Feature Branch**: `001-multilingual-learning-core`

**Created**: 2026-12-23

**Status**: Draft

**Input**: User description: "Several language learning tools like Multi-skill exercises: Mixing reading, writing, listening, and speaking prompts, plus placement tests so you don't have to start from scratch. AI mistake explanations and tracking a score. It should be about learning multiple languages. For now Dutch to Spanish, Dutch to Portugese, Dutch to French, Dutch to Hungarian and Ducth to Japanese. From level A1 to C2. Keeping track of earlier results."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Practise a mixed-skill session in a chosen course (Priority: P1)

A Dutch-speaking learner opens the app, chooses one of the five courses (Dutch → Spanish,
Portuguese, French, Hungarian or Japanese) and a level (A1–C2), and starts a practice session. The
session mixes reading, writing, listening and speaking exercises. After every answer the learner
immediately sees whether it was right, the correct answer, and the points earned. At the end of the
session the learner sees a session score, broken down per skill.

**Why this priority**: Practising is the core value of the app. Without it nothing else (placement,
explanations, history) is useful. A single course at a single level with mixed exercises is
already a usable product.

**Independent Test**: Choose "Dutch → Spanish, A1", complete a full session, and confirm that it
contained all four skill types, that feedback appeared after each answer, and that a session
score with a per-skill breakdown was shown at the end.

**Learning method**: active recall (the learner produces answers in writing, dictation and
speaking, not only recognises them) and immediate feedback after every answer. Effect on the
learner is measured by the per-skill score trend per level over sessions (FR-021) and by review
accuracy (SC-006).

**Acceptance Scenarios**:

1. **Given** the learner has not chosen a course, **When** they open the app, **Then** they can
   choose any course that has content installed, and any level from A1 to C2 that has content
   (at first release: Dutch → Spanish, all six levels).
2. **Given** a course and level are chosen, **When** the learner starts a session, **Then** the
   session contains exercises from at least three of the four skills (reading, writing, listening,
   speaking), and every skill appears at least once across any two consecutive sessions.
3. **Given** the learner submits an answer, **When** it is checked, **Then** the app shows within
   2 seconds whether it is correct, the expected answer, and the points earned.
4. **Given** the learner finishes a session, **When** the summary appears, **Then** it shows the
   total score and the score per skill.
5. **Given** a writing exercise in Japanese (once that course's content is added), **When** the
   learner answers, **Then** answers in the expected Japanese script are accepted, and at A1–A2 a
   reading aid (kana or romanisation) is shown alongside kanji.
6. **Given** a speaking exercise, **When** the learner speaks their answer, **Then** the app
   recognises the speech on the learner's own computer, shows what it understood, and marks the
   answer correct / almost correct / incorrect.

---

### User Story 2 - Take a placement test to start at the right level (Priority: P2)

A learner who already knows some of a language takes a placement test for that course instead of
starting at A1. The test covers all four skills, adapts its difficulty to the learner's answers,
and ends by recommending a CEFR level (A1–C2) with a short per-skill summary. The learner can
accept the recommendation or choose a different level.

**Why this priority**: The user explicitly does not want to start from scratch. Placement makes
the app useful to learners who are not beginners, but practice (US1) must exist first.

**Independent Test**: Take the placement test for "Dutch → Spanish" answering all questions
correctly up to B1 level and incorrectly above it; confirm the app recommends B1 and that the
course then opens at B1.

**Acceptance Scenarios**:

1. **Given** a course the learner has not started, **When** they open it, **Then** they are
   offered a placement test or a start at A1.
2. **Given** the learner completes the test, **When** the result appears, **Then** it shows one
   recommended level and a per-skill indication, and the learner can accept it or pick another
   level.
3. **Given** a learner stops the test halfway, **When** they return later, **Then** they can resume
   it or restart it.
4. **Given** a learner already has a placement result, **When** they retake the test, **Then** the
   new result is stored and the previous one remains visible in their history.

---

### User Story 3 - Understand mistakes through explanations (Priority: P3)

When a learner gets an answer wrong, they can ask for an explanation. The app explains, in Dutch,
why the answer is wrong (for example a verb conjugation, gender agreement, word order or particle
error), shows the corrected answer, and gives one short tip or similar example. The explanation
refers to the learner's actual answer, not a generic text.

**Why this priority**: Explanations turn mistakes into learning and are a clear differentiator,
but practice with right/wrong feedback (US1) already works without them.

**Independent Test**: In a Spanish writing exercise, answer "yo es" instead of "yo soy", request an
explanation, and confirm it names the conjugation error, shows the correct form and is written in
Dutch.

**Learning method**: corrective feedback that explains the learner's own error. Effect on the
learner is measured by how often explained mistakes are answered correctly when they return as
review items (SC-010).

**Acceptance Scenarios**:

1. **Given** an incorrect answer, **When** the learner requests an explanation, **Then** an
   explanation in Dutch appears that names the type of mistake, shows the corrected answer and
   includes a tip or example.
2. **Given** an answer that is correct but differs from the expected answer (e.g. a valid
   synonym), **When** it is checked, **Then** it is accepted as correct or flagged as "also
   acceptable", not marked wrong.
3. **Given** explanations are not available at that moment, **When** the learner requests one,
   **Then** the app says so clearly and still shows the correct answer; practice continues
   normally.

---

### User Story 4 - Track progress and review earlier results (Priority: P4)

The learner opens a progress overview per course showing their current level, scores over time,
strengths and weaknesses per skill, past placement results, and their history of sessions.
Mistakes from earlier sessions come back later as review items, scheduled with spaced repetition,
until the learner answers them correctly over increasing intervals.

**Why this priority**: The user wants earlier results tracked. History and review build on data
produced by US1–US3.

**Independent Test**: Complete three sessions in "Dutch → Spanish" on different days with known
mistakes; confirm the overview shows all three sessions with scores and that the earlier mistakes
reappear in later sessions as review items.

**Acceptance Scenarios**:

1. **Given** the learner has completed sessions in several courses, **When** they open the
   progress overview, **Then** each course shows its own level, score history and per-skill
   results, kept separate from other courses.
2. **Given** the learner made a mistake in an earlier session, **When** that item becomes due for
   review, **Then** it is included in a later session.
3. **Given** the learner's average score at their current level over the last five sessions is
   at least 80%, **When** they finish a session, **Then** the app suggests moving to the next
   level.
4. **Given** the learner closes and reopens the app, **When** they view progress, **Then** all
   earlier results are still there.
5. **Given** the learner chooses to export or delete their data, **When** they confirm, **Then**
   all their results are exported to a readable file or permanently removed.

---

### Edge Cases

- The learner has no microphone or denies microphone access: speaking exercises are skipped
  (or replaced by another skill) and this does not lower the session score.
- Speech recognition is unsure what was said (e.g. background noise, very quiet speech): the app
  asks the learner to try again (up to 3 attempts) instead of marking the answer wrong.
- The learner's computer is too slow or lacks memory for the local AI or speech recognition: the
  app says so, the affected feature is turned off, and the rest of the app keeps working.
- The local AI's explanation contradicts the expected answer in the content: the content's
  expected answer wins and is always shown.
- The speech model is still downloading or failed to install: speaking exercises are skipped as
  with no microphone, and the learner is told why.
- The learner has no audio output: listening exercises offer to be skipped; the transcript is
  shown only after answering or skipping.
- A writing answer contains a small typo or a missing accent (e.g. "pao" for "pão"): it is marked
  "almost correct" with the accent highlighted, earning partial points.
- Japanese input in kana vs. kanji vs. romanisation: accepted forms per exercise are defined in
  the content; a valid alternative script is not marked wrong.
- The learner switches course mid-session: the unfinished session is saved and can be resumed.
- A level has fewer exercises available than a session needs: the session is shorter and says so,
  rather than repeating exercises in the same session.
- The app is closed unexpectedly during a session or placement test: answers given so far are not
  lost.
- Placement test answers are all wrong: the recommendation is A1; all right: the recommendation is
  C2.

## Requirements *(mandatory)*

### Functional Requirements

**Courses and levels**

- **FR-001**: The app MUST support five courses with Dutch as the source language: Spanish,
  Portuguese, French, Hungarian and Japanese. Only courses whose content is installed are shown
  to the learner.
- **FR-002**: Each course MUST be organised into the six CEFR levels A1, A2, B1, B2, C1, C2.
- **FR-003**: Course content (exercises, answers, explanations of grammar, audio) MUST be loaded
  from content files, so that a new course or level can be added without changing the app.
  The first release MUST ship complete content for Dutch → Spanish at all six levels (A1–C2).
  Portuguese, French, Hungarian and Japanese are added in later releases as content only.
- **FR-004**: The learner MUST be able to work in several courses in parallel, each with its own
  level and progress.

**Multi-skill exercises**

- **FR-005**: The app MUST provide exercises for four skills: reading (e.g. comprehension
  questions on a text), writing (e.g. translate or complete a sentence), listening (e.g. answer a
  question about, or transcribe, an audio fragment) and speaking (respond aloud to a prompt).
- **FR-006**: A practice session MUST mix skills as described in US1 scenario 2 and MUST consist
  of 10–20 exercises by default.
- **FR-007**: Every exercise MUST be assigned to exactly one course, one CEFR level and one primary
  skill.
- **FR-008**: The app MUST give feedback after each answer: correct / almost correct / incorrect,
  the expected answer, and points earned.
- **FR-009**: Writing answers MUST be checked tolerantly: case and surrounding whitespace are
  ignored, accepted alternative answers defined in the content count as correct, and minor errors
  (one typo or missing diacritic) count as "almost correct". In fill-in exercises, where the form of
  the word is what is asked, a typo counts as incorrect (changed 2026-12-26).
- **FR-010**: Speaking answers MUST be assessed automatically by speech recognition running on
  the learner's computer. The app MUST show the learner the text it recognised, compare it with
  the accepted answers using the same tolerant rules as FR-009, and award points accordingly.
  Recordings of the learner's voice MUST NOT leave the computer and MUST NOT be kept after the
  answer has been assessed, unless the learner chooses to save them.
- **FR-011**: Every listening and speaking exercise MUST have model audio in the target language
  that the learner can replay.

**Placement test**

- **FR-012**: Each course MUST offer a placement test covering all four skills that recommends one
  CEFR level from A1 to C2.
- **FR-013**: The placement test MUST adapt its difficulty to previous answers and MUST be
  designed to take about 25 minutes for a typical learner (at most 8 blocks of questions). It
  MUST NOT impose a time limit: the learner can pause and resume at any time (WCAG 2.2.1).
- **FR-014**: The learner MUST be able to skip the test (start at A1), accept the recommended
  level, or choose a different level.
- **FR-015**: Placement progress MUST be saved so the test can be resumed after interruption.

**Mistake explanations**

- **FR-016**: For any incorrect or almost-correct answer the learner MUST be able to request an
  explanation, written in Dutch, that names the mistake type, shows the corrected answer and gives
  a tip or example, based on the learner's actual answer.
- **FR-017**: Explanations MUST be produced by an AI model running on the learner's own computer,
  without an internet connection. The learner's answers MUST NOT be sent anywhere to produce an
  explanation.
- **FR-018**: If an explanation cannot be produced, the app MUST say so and continue normally.

**Scores, history and review**

- **FR-019**: The app MUST award points per exercise (full points for correct, partial for almost
  correct, none for incorrect) and compute a session score as a percentage, overall and per skill.
- **FR-020**: The app MUST keep a permanent history per course of every session (date, level,
  score overall and per skill) and every placement result.
- **FR-021**: The app MUST show a progress overview per course: current level, score trend over
  time, and per-skill strengths and weaknesses.
- **FR-022**: Incorrectly answered items MUST be scheduled for review using spaced repetition and
  included in later sessions when due.
- **FR-023**: The app MUST suggest moving up a level when the learner scores at least 80% over
  their last five sessions at the current level; the learner decides whether to move.
- **FR-024**: The learner MUST be able to export all their data to a readable file and to delete
  all their data permanently.

**Privacy and accessibility (from the constitution)**

- **FR-025**: All learning, placement and progress features MUST work without an internet
  connection, and learner data MUST stay on the learner's computer.
- **FR-026**: All features MUST be usable with the keyboard alone and with a screen reader; correct
  and incorrect feedback MUST NOT be conveyed by colour alone.
- **FR-027**: The app's interface MUST be in Dutch, with interface texts kept separate from code
  so other interface languages can be added later.
- **FR-028**: On first start the learner MUST be able to begin practising immediately. The
  one-time model download (after consent) runs in the background; until a model is ready, the
  feature that needs it (speaking or explanations) shows "nog niet beschikbaar" and speaking
  exercises are skipped without lowering the score.

### Key Entities

- **Learner profile**: the person using the app on this computer; holds interface preferences and
  owns all progress data.
- **Course**: a source → target language pair (e.g. Dutch → Japanese) with its six levels.
- **Level**: a CEFR level (A1–C2) within a course, grouping its exercises.
- **Exercise**: a single task with a course, level, primary skill, prompt (text and/or audio),
  expected answer(s) and accepted alternatives.
- **Session**: one practice run: course, level, date, the exercises given, the learner's answers,
  points and resulting scores.
- **Answer attempt**: the learner's response to one exercise, its result (correct / almost /
  incorrect), points, and optional explanation.
- **Placement test result**: course, date, recommended level, per-skill indication, and the level
  the learner chose.
- **Review item**: an exercise the learner got wrong, with its next due date and review history.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A new learner can choose a course and finish their first exercise within 2 minutes
  of opening the app for the first time.
- **SC-002**: 90% of learners complete a placement test in 25 minutes or less, and in a test with 10
  learners of known level, at least 8 are placed at their known level or one level away.
- **SC-003**: Feedback on an answer appears within 2 seconds in 95% of cases; an explanation
  appears within 10 seconds in 95% of cases.
- **SC-004**: In a review of 50 explanations of real mistakes, at least 90% correctly identify the
  mistake and are understandable to a Dutch speaker.
- **SC-005**: 100% of completed sessions and placement results are still visible in the history
  after the app is restarted.
- **SC-006**: Learners who use the app for 4 weeks answer at least 70% of their due review items
  correctly.
- **SC-007**: Every feature can be completed using only the keyboard and a screen reader.
- **SC-008**: For clearly spoken Spanish answers by Dutch learners, speech recognition marks at
  least 90% of correct spoken answers as correct (tested with 100 recorded answers).
- **SC-009**: With the network disconnected, every feature (including explanations and speech
  recognition) works for a full session.
- **SC-010**: At least 70% of mistakes for which the learner read an explanation are answered
  correctly at their first review.

## Assumptions

- One learner per installation; multiple profiles on the same computer are out of scope for this
  feature.
- The learner's native/interface language is Dutch; explanations and instructions are in Dutch.
- Exercise content is reviewed for correctness before it is shipped; the app does not generate
  practice content on the fly in this feature.
- The local AI model and speech-recognition model are installed with the app (or downloaded
  once during setup, which is the only network use and sends no learner data). This makes the
  install several gigabytes.
- The target computer is a typical laptop or desktop from the last ~5 years with at least 8 GB of
  memory; SC-003's explanation time applies to such a machine.
- Speech recognition must work at least for Spanish in the first release; recognition quality for
  Hungarian and Japanese is verified when those courses are added.
- Model audio for listening and speaking exercises comes with the content (recorded or
  pre-generated speech); producing that audio is a content task, not part of the app.
- Session length defaults to 10–20 exercises; the learner cannot customise it in this feature.
- Gamification (streaks, badges, leaderboards) is out of scope.
- The spaced-repetition method and scoring weights are chosen in the plan, as the constitution
  requires.
