# Feature Specification: Structured courses with chapters

**Feature Branch**: `002-course-chapters`

**Created**: 2026-12-25

**Status**: Draft

**Input**: User description: "Turn each course into a structured course from A1 to C2, divided per level into chapters (units), so a learner can really learn the language from scratch and work towards C2. Each chapter has a topic and a learning goal based on the CEFR can-do statements (for Spanish following the Instituto Cervantes Plan Curricular). It teaches before it tests: a short Dutch explanation of the grammar, new vocabulary with audio, and a text or dialogue to read and listen to, followed by exercises for all four skills. Learners work through chapters in order but can open any chapter; progress is tracked per chapter, and finishing a chapter is visible. Mixed practice sessions and spaced-repetition review keep drawing on everything learned so far. The placement test recommends a starting chapter, not only a level. The content format, validator and statistics support chapters and set realistic content targets per level (number of chapters, words and exercises). Content is drafted with AI help and reviewed by a fluent Spanish speaker before release, especially from B2 upward; sources and licences of reused material (e.g. Tatoeba) are recorded."

**Builds on**: [001-multilingual-learning-core](../001-multilingual-learning-core/spec.md) (practice
sessions, placement test, explanations, progress and review). Everything in 001 keeps working; this
feature adds structure and teaching to it.

## Clarifications

### Session 2026-12-25

- Q: Which content must be complete and reviewed when this feature is released? → A: The
  structure and tools, plus all of Spanish A1 (at least 10 reviewed chapters); A2–C2 follow as
  separate content work.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Learn a chapter: first the lesson, then the exercises (Priority: P1)

A Dutch-speaking learner opens the next chapter of their course, for example "A1 · Hoofdstuk 3 –
Familie". The chapter starts by teaching: a short explanation in Dutch of the grammar point (for
example the verb *tener* and possessive words), a list of new words with their translation and
audio, and a short text or dialogue in Spanish to read and listen to. When the learner is ready,
they practise the chapter: exercises for reading, writing, listening and speaking that use exactly
this chapter's words and grammar. At the end they see their score and whether the chapter is
finished.

**Why this priority**: This is the change the learner asked for: the app must teach, not only
test. One complete chapter (lesson plus exercises) is already a usable product for a beginner.

**Independent Test**: Open the first A1 chapter in a fresh install, read the grammar explanation,
play the audio of three new words and the dialogue, then do the chapter's exercises; confirm every
exercise uses only words and grammar from this chapter (or earlier ones) and that the chapter shows
as finished after a passing score.

**Learning method**: explicit instruction (grammar in Dutch), comprehensible input (a text or
dialogue at the learner's level with audio), then active recall in all four skills with immediate
feedback (001). Effect is measured by the share of a chapter's words answered correctly at their
first review (SC-004).

**Acceptance Scenarios**:

1. **Given** a chapter, **When** the learner opens it, **Then** they see its topic, its learning
   goal as a can-do statement in Dutch (e.g. "Je kunt vertellen wie er in je familie zijn"), and
   its parts: uitleg (grammar), woorden (vocabulary), tekst (text or dialogue), oefenen (exercises).
2. **Given** the vocabulary part, **When** the learner opens it, **Then** each word shows the
   Spanish word (with article for nouns), the Dutch meaning, an example sentence, and a button to
   play its audio.
3. **Given** the text or dialogue, **When** the learner opens it, **Then** they can read it, play
   and replay its audio, and show or hide a Dutch translation.
4. **Given** the learner starts the chapter's exercises, **When** they work through them, **Then**
   the exercises cover all four skills and use only the vocabulary and grammar of this chapter and
   earlier chapters of the course.
5. **Given** the learner completes a chapter round (up to 20 of the chapter's exercises) with a
   passing score, **When** the summary appears, **Then** the chapter is marked as finished, and the
   next chapter is offered.

---

### User Story 2 - Follow the course and see where you are (Priority: P2)

The learner opens a course and sees its structure: the six levels and, per level, the chapters with
their topics. The next chapter to study is highlighted, finished chapters are marked as finished,
and chapters in progress show how far the learner got. The learner normally goes through the
chapters in order, but can open any chapter, also a later one or one at another level.

**Why this priority**: Without an overview the learner cannot follow a path from A1 to C2 or see
their progress. It builds on chapters existing (US1).

**Independent Test**: Finish chapter 1 and start chapter 2 of A1, then open the course overview;
confirm chapter 1 shows as finished, chapter 2 as in progress and recommended next, and that a B1
chapter can be opened directly.

**Acceptance Scenarios**:

1. **Given** a course, **When** the learner opens its overview, **Then** they see every level with
   its chapters (number, topic, status: not started / in progress / finished) and how many chapters
   of each level they have finished.
2. **Given** the learner has finished some chapters, **When** they open the overview, **Then** the
   first chapter that is not finished is highlighted as the next step.
3. **Given** the learner opens a chapter that comes later than the next step, **When** it opens,
   **Then** it works normally, with a short note that earlier chapters are recommended first.
4. **Given** all chapters of the learner's current level are finished, **When** they finish the
   last one, **Then** the app suggests moving to the next level; the learner decides.
5. **Given** the learner closes and reopens the app, **When** they open the overview, **Then** all
   chapter progress is still there.

---

### User Story 3 - Keep everything learned alive (Priority: P3)

Besides chapters, the learner can start a mixed practice session as in 001. The exercises now come
from all chapters the learner has studied so far, with the emphasis on recent chapters, and never
from chapters they have not opened yet. The words of each studied chapter, and the learner's
mistakes, come back as review items over growing intervals (spaced repetition).

**Why this priority**: Long-term retention needs repetition across chapters; it builds on the
chapter content (US1) and the review system of 001.

**Independent Test**: Study chapters 1 and 2 of A1 only, then start a mixed session on a later
(simulated) day; confirm all exercises come from chapters 1–2, and that words from chapter 1 come
back as review items when due.

**Acceptance Scenarios**:

1. **Given** the learner has studied chapters 1–4, **When** they start a mixed session, **Then**
   every exercise comes from chapters 1–4, and at least half of them from the two most recent of
   those chapters.
2. **Given** the learner has studied a chapter's vocabulary, **When** those words are due for
   review, **Then** they appear in a later session as review items.
3. **Given** the learner has opened no chapter yet, **When** they start a mixed session, **Then**
   it is built as in 001 from the level's exercises.

---

### User Story 4 - Start at the right chapter (Priority: P4)

A learner who already knows some Spanish takes the placement test (001). The result now names a
starting chapter, for example "B1 · Hoofdstuk 4 – Op reis", based on which chapters' material the
learner already masters. Chapters before it are marked as "overgeslagen via de niveautest"; the
learner can still open them at any time.

**Why this priority**: Extends the existing placement test; useful for non-beginners, but the
course must exist first (US1, US2).

**Independent Test**: Take the placement test answering everything up to and including the first
three B1 chapters correctly and everything after wrong; confirm the recommended start is B1
chapter 4 and that earlier chapters are marked as skipped.

**Acceptance Scenarios**:

1. **Given** the learner completes the placement test, **When** the result appears, **Then** it
   shows the recommended level and the recommended starting chapter, and the learner can accept it
   or choose another chapter.
2. **Given** the learner accepts a starting chapter, **When** they open the course overview,
   **Then** earlier chapters are marked as skipped by the placement test (not as finished) and the
   starting chapter is the next step.
3. **Given** a skipped chapter, **When** the learner opens and finishes it, **Then** it is marked
   as finished like any other chapter.

---

### User Story 5 - Write and check course content at scale (Priority: P5)

A content author (assisted by AI) writes chapters as content files and a fluent Spanish speaker
reviews them. The validator checks each chapter's structure, completeness and audio; the
statistics show per level how many chapters, words and exercises there are against the targets,
and how many chapters are reviewed. Material reused from other sources (such as example sentences
from Tatoeba) carries its source and licence, and the app shows the required attribution.

**Why this priority**: Needed to produce the large amount of content; it does not change what the
learner sees, but nothing ships without it.

**Independent Test**: Add a chapter with one missing word audio and one reused sentence without a
licence; confirm the validator names both problems with file, chapter and item; fix them and
confirm the statistics count the chapter and show it as "concept" until it is marked reviewed.

**Acceptance Scenarios**:

1. **Given** a chapter file with a missing part (no grammar explanation, no text, a skill without
   exercises, a word without audio), **When** the validator runs, **Then** it reports each problem
   with file, chapter and item, and the chapter is not shown to learners.
2. **Given** content for a level, **When** the statistics run, **Then** they show the number of
   chapters, new words and exercises per skill against the targets, and the number of reviewed
   chapters.
3. **Given** a chapter that is not marked as reviewed, **When** a release is prepared, **Then** that
   chapter is not included for learners.
4. **Given** reused material with a source and licence, **When** the learner opens the app's
   "Bronnen" (credits) screen, **Then** the source and licence are listed as the licence requires.

---

### Edge Cases

- **A learner has history from before chapters existed** (001 sessions at a level): their history,
  scores and review items stay; chapters start as "not started" unless a placement result places
  them later.
- **Content is updated** (a chapter is improved or a new chapter is inserted between existing
  ones): chapter progress follows the chapter's stable identifier, not its position; a finished
  chapter stays finished; a newly inserted earlier chapter shows as not started without changing
  the next-step logic for chapters already finished.
- **A chapter is light on one skill** (e.g. a reading-heavy C2 chapter): it still has at least one
  exercise per skill (FR-007); the level's targets may lower that skill's share (C1–C2 speaking
  10%, FR-021), and a chapter below its share gets a target warning, not an error.
- **Speaking is unavailable or the microphone is missing**: chapter exercises behave as in 001
  (skip without losing points); a chapter can still be finished.
- **Audio of a word or text is missing or cannot play**: the text is still shown; the learner can
  continue; the validator would have reported it before release.
- **The learner finishes every chapter of C2**: the course overview says so; mixed practice and
  review continue.
- **A level has no chapters yet** (content not written): the level shows as "nog niet beschikbaar";
  the placement test does not recommend a chapter there.
- **The learner reaches a passing score without opening the lesson parts**: the chapter is not
  finished until the lesson has been opened; the app points to the part not yet opened.

## Requirements *(mandatory)*

### Functional Requirements

**Course structure**

- **FR-001**: Each course MUST be organised per CEFR level into an ordered list of chapters. A
  chapter MUST have a stable identifier, a number within its level, a topic, and a learning goal
  written as a can-do statement in Dutch, linked to the CEFR descriptor it serves.
- **FR-002**: For Spanish, the chapters' topics, grammar and vocabulary per level MUST follow the
  Instituto Cervantes *Plan Curricular* inventories for that level; each chapter MUST record which
  inventory items (grammar points, functions, vocabulary areas) it covers.
- **FR-003**: Each chapter MUST contain a lesson with three parts — a grammar explanation in Dutch,
  a vocabulary list, and a text or dialogue in the target language — followed by exercises.
- **FR-004**: The grammar explanation MUST be in Dutch, at most about 400 words, with examples in
  the target language that use only this chapter's and earlier chapters' vocabulary.
- **FR-005**: Each vocabulary item MUST have the target-language form (nouns with article/gender),
  the Dutch meaning, an example sentence, and audio of the word and of the example sentence.
- **FR-006**: Each text or dialogue MUST have audio of the whole text, a full Dutch translation the
  learner can show or hide, and a transcript; it MUST use only vocabulary from this chapter and
  earlier chapters, apart from at most a few words glossed in the text.
- **FR-007**: Each chapter MUST have exercises for all four skills (at least one each), and its
  exercises MUST use only vocabulary and grammar from this chapter and earlier chapters of the
  course. Unknown words are reported by the validator as warnings (FR-019) and resolved in the
  human review (FR-022); SC-008 measures the result.

**Learning path and progress**

- **FR-008**: The learner MUST see a course overview with all levels and chapters, each chapter's
  status (not started, in progress, finished, skipped via placement), and per level how many
  chapters are finished.
- **FR-009**: The app MUST highlight the first chapter that is not finished (or skipped) as the
  recommended next step, and MUST let the learner open any chapter at any time, with a note when it
  comes after the recommended next step.
- **FR-010**: A chapter MUST count as finished when the learner has opened all three lesson parts
  and completed one chapter round — a practice session of up to 20 of the chapter's exercises
  covering all four skills — with an overall score of at least 70%. The learner MAY do more rounds
  (later rounds prefer exercises not seen yet); the best round score counts.
- **FR-011**: When every chapter of the learner's current level is finished (or skipped via
  placement), the app MUST suggest moving to the next level; the learner decides. This replaces the
  level-up rule of 001 (FR-023 there) for levels that have chapters.
- **FR-012**: Chapter progress MUST be kept permanently per course, MUST survive app restarts and
  content updates (by stable chapter identifier), and MUST be part of the data export and the
  "delete all data" action of 001.

**Practice and review across chapters**

- **FR-013**: A mixed practice session MUST draw its exercises only from chapters the learner has
  opened, with at least half of them from the two most recently opened chapters; if no chapter has
  been opened it MUST behave as in 001.
- **FR-014**: Once the learner has opened a chapter's vocabulary, each of its words MUST become a
  review item scheduled with spaced repetition, in addition to the mistake-based review items of
  001; due vocabulary items MUST appear in later sessions.
- **FR-015**: Review in a session (001: at most 30% of a session) MUST include due vocabulary items
  and due mistake items from all opened chapters of the course, never from unopened chapters.

**Placement**

- **FR-016**: The placement test result MUST recommend a starting chapter in addition to a level:
  the first chapter of the recommended level whose material the learner did not master in the test.
- **FR-017**: When the learner accepts a placement result, chapters before the starting chapter
  MUST be marked as skipped via placement (not finished); the learner MAY choose another starting
  chapter.

**Content format, validation and statistics**

- **FR-018**: The content format MUST describe chapters, their lessons, vocabulary, texts and
  exercises, and MUST let every exercise and vocabulary item belong to exactly one chapter.
- **FR-019**: The content validator MUST check per chapter: required lesson parts present, all
  audio files present, every skill has exercises, vocabulary used in exercises and
  texts is introduced in this or an earlier chapter (reporting unknown words as warnings), unique
  identifiers, a review status, and source and licence for reused material. Whether the *grammar*
  used is introduced in this or an earlier chapter cannot be checked automatically and is part of
  the human review (FR-022). Problems MUST be reported with file, chapter and item; a chapter with
  errors MUST NOT be shown to learners.
- **FR-020**: The content statistics MUST report per level the number of chapters, new vocabulary
  items, exercises per skill, and reviewed chapters, against the targets of FR-021.
- **FR-021**: The content targets per level MUST be: A1 at least 10 chapters, A2 at least 12, B1 at
  least 14, B2 at least 14, C1 at least 12 and C2 at least 10; at least 30 new vocabulary items
  per chapter at A1–A2 and at least 40 from B1 upward; and at least 40 exercises per chapter with
  at least 20% per skill (C1–C2 may lower speaking to 10%).

**Authoring, review and sources**

- **FR-022**: Each chapter MUST carry a review status: concept, AI-checked (with date) or reviewed
  (with the reviewer's initials and date). Only reviewed and AI-checked chapters MUST be included in
  a release; AI-checked chapters MUST be shown with a clear mark that no person has checked them,
  and MUST NOT count as reviewed. Concept chapters MAY be shown in development builds with a clear
  "concept" mark. *(Changed 2026-12-26: the app is for the owner's personal use and no reviewer is
  available. Before the app is shared with others, its chapters MUST be reviewed by a person.)*
- **FR-023**: Chapters from B2 upward MUST be reviewed by a speaker with at least C1 level in the
  target language before they are marked reviewed; A1–B1 chapters MUST be reviewed by a fluent
  speaker as well.
- **FR-024**: Material reused from other sources MUST record its source, author where required,
  and licence; only licences that allow this use (e.g. CC-BY, CC-BY-SA with the same licence for
  the derived item, public domain) are allowed. The app MUST show a "Bronnen" screen listing the
  sources and licences as their licences require.
- **FR-025**: AI-drafted content MUST be marked as such in the content files until reviewed by a
  person; the
  AI MUST NOT be used at runtime to generate lesson content (lessons are content, constitution IV).

**Inherited from 001**

- **FR-026**: Everything in this feature MUST work offline, keep learner data on the learner's
  computer, be fully usable with keyboard and screen reader, and have a Dutch interface (001
  FR-025–FR-027). Every audio item MUST have a text alternative.

### Key Entities

- **Chapter**: one unit of a course level: stable identifier, level, number, topic, can-do goal (in
  Dutch) with its CEFR descriptor, covered curriculum items, review status and reviewer, sources.
- **Lesson**: the teaching part of a chapter: grammar explanation (Dutch, with examples),
  vocabulary list, text or dialogue (with audio, transcript and Dutch translation).
- **Vocabulary item**: a word or fixed expression introduced in one chapter: target-language form
  (with article/gender), Dutch meaning, example sentence, audio; becomes a review item once studied.
- **Exercise** (from 001): now belongs to exactly one chapter.
- **Chapter progress**: per learner and chapter: status (not started, in progress, finished, skipped
  via placement), which lesson parts were opened, best exercise score, finished date.
- **Source**: where reused material comes from: name, author where required, licence, link.
- **Content target**: per level, the minimum number of chapters, new words per chapter, exercises
  per chapter and share per skill (FR-021).

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A Dutch beginner can open the first A1 chapter, go through all lesson parts and finish
  its exercises in one sitting of at most 60 minutes, using only the keyboard if they choose.
- **SC-002**: At release of this feature, all of Spanish A1 is written and reviewed: it meets the
  targets of FR-021 (at least 10 chapters, at least 30 new words and 40 exercises per chapter),
  the validator reports 0 errors, and 100% of the A1 chapters are marked reviewed or, for personal
  use, AI-checked (FR-022). A2–C2 follow
  as separate content work and are not required for this feature.
- **SC-003**: 100% of reused items in the released content have a recorded source and an allowed
  licence, and every one of them appears on the "Bronnen" screen.
- **SC-004**: Learners who finish a chapter answer at least 75% of that chapter's vocabulary review
  items correctly at their first review.
- **SC-005**: In a test with 10 learners of known level, the placement test recommends the chapter
  a Spanish teacher would choose, or one chapter before or after it, for at least 8 of them.
- **SC-006**: Opening any chapter part, or starting its exercises, shows its content within 2
  seconds, also without an internet connection.
- **SC-007**: Every chapter part can be completed using only the keyboard and a screen reader, and
  every audio item has a text alternative.
- **SC-008**: In review of 20 randomly chosen exercises per level, at least 95% use only vocabulary
  and grammar from their chapter or earlier chapters.

## Assumptions

- **Chapter numbers per level** (FR-021) follow common course books built on the CEFR (10–15 units
  per level) and give roughly 70 chapters from A1 to C2; with about 40 exercises each that is
  2,800+ exercises and, with 30–40+ new words per chapter, about 2,500 words, in line with
  commonly cited vocabulary sizes up to C1. C2 vocabulary growth largely comes from texts.
- **"Finished" threshold** (FR-010) is 70%: high enough to show mastery, low enough not to block
  progress on one weak skill; the learner can repeat a chapter.
- **Moving up** (FR-011) is suggested per level when all its chapters are done; 001's
  "five sessions at 80%" rule remains only for levels without chapters.
- **The learner may skip ahead** at any time (FR-009); the app recommends but never locks.
- **Content is drafted with AI help** (for example by Claude) and reviewed by a human before
  it is shared with others (FR-022–FR-023); arranging reviewers is the project owner's
  responsibility. For the owner's personal use an AI check is enough.
- **Tatoeba** sentences are available under CC-BY 2.0 FR (some CC0) with audio under various
  licences; only items whose licence allows reuse with attribution are used.
- **Content in scope** (clarified 2026-12-25): this feature delivers the chapter structure, the
  tools (format, validator, statistics, review status, sources) and all of Spanish A1. Levels
  A2–C2 keep the 001 sample content until their chapters are written, and show their chapters as
  "nog niet beschikbaar" where none exist yet.
- **Spanish (nl-es) is the only course** whose chapters are written in this feature; the format
  supports the later courses (Portuguese, French, Hungarian, Japanese) without changes, including
  right-to-left scripts and reading aids (001).
- **The local AI explanations** (001 US3) also work for chapter exercises; they may mention the
  chapter's grammar point, which is passed to the model as context.
- **Existing sample content** (120 exercises from 001) is replaced by chapter content; learner
  history created with it remains visible.
