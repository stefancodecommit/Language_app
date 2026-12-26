# Research: Structured courses with chapters (002)

Builds on [001 research](../001-multilingual-learning-core/research.md); decisions there (stack,
database, local AI, speech, FSRS, checker, Piper TTS, packaging) stay unless changed below.

## C1. Content format version 2: chapters as files

- **Decision**: `formatVersion: 2`. A level with chapters is a folder `content/<course>/<level>/`
  with one JSON file per chapter (`01-kennismaken.json`, …). A chapter file holds the chapter's
  metadata, its lesson (grammar, vocabulary, text) and its exercises. Levels without chapters keep
  the version-1 level file (`B1.json`), so a course can mix both while content is written (spec:
  A2–C2 keep sample content). The manifest lists the levels; the importer decides per level from
  what exists.
- **Stable identifiers**: a chapter's id is `<course>.<level>.<slug>` (e.g. `nl-es.A1.familie`);
  its position comes from a separate `number` field. Exercise and word ids extend the chapter id
  (`nl-es.A1.familie.w.001`, `nl-es.A1.familie.v.001`). Inserting or renumbering chapters never
  changes ids, so progress and review items survive content updates (spec edge case, FR-012).
- **Rationale**: one file per chapter keeps files reviewable (one review per file, small diffs) and
  lets authors and reviewers work chapter by chapter; JSON stays the single source of truth with a
  Zod schema and generated JSON Schema, as in 001 (constitution IV).
- **Alternatives**: one file per level (too large: ~40 exercises × 12 chapters plus lessons);
  Markdown with front matter (nice to write, but exercises need strict structure and validation);
  a database editor (needs a UI we do not have; content would no longer be versioned files).

## C2. Lesson text: structured blocks, not HTML or Markdown

- **Decision**: The grammar explanation is an array of blocks: `p` (paragraph), `list`, `table`,
  `example` (target sentence + Dutch translation) and `tip`. Inside text, target-language words are
  marked `{{…}}` (e.g. `Het werkwoord {{tener}} betekent "hebben".`). The UI renders `{{…}}` with
  the course's `lang` and `dir` (WCAG 3.1.2 Language of Parts) and never renders raw HTML.
- **Rationale**: safe (no HTML injection from content), accessible (language of parts, real lists
  and tables), checkable (the validator can find target words in explanations and check them
  against the vocabulary), and simple to write.
- **Alternatives**: HTML (unsafe, needs sanitising, hard to validate); Markdown (needs a parser
  dependency and still lacks language marking).

## C3. "Only known words" check (FR-007, FR-019, SC-008)

- **Decision**: The validator tokenises all target-language text of a chapter (texts, examples,
  exercise prompts and answers) and reports tokens that are not known: a token is known if it is a
  form of a vocabulary item of this or an earlier chapter (each item lists its `forms`, e.g.
  `tener`: `tengo, tienes, tiene…`), is in the course's basic word list
  (`content/<course>/lexicon.json`: articles, pronouns, prepositions, numbers, common forms), is a
  name, or is glossed in that text. Unknown words are **warnings** with file, chapter, item and word;
  the statistics count them per chapter. Human review decides (SC-008 is measured by review).
- **Rationale**: a reliable Spanish lemmatiser offline is a large dependency for a content-time
  check; explicit `forms` are written together with the vocabulary (by the AI-assisted author) and
  make the check exact and language-independent (works for Hungarian and Japanese later).
- **Alternatives**: a lemmatiser library (accuracy and maintenance unclear for 5 languages);
  making unknown words errors (would block drafts with one stray word).

## C4. Content targets and statistics (FR-020, FR-021)

- **Decision**: Targets are data in `content/<course>/targets.json` (per level: chapters,
  words per chapter, exercises per chapter, minimum share per skill), defaulting to the spec's
  values. `npm run content:stats` reports per level and per chapter: words, exercises per skill,
  unknown-word warnings, review status; it exits 1 if a level marked as "in release" misses a
  target. The 001 R9 target (200 exercises per level) is replaced.
- **Rationale**: targets differ per language (Japanese needs more vocabulary per level); keeping
  them as data follows constitution IV.

## C5. Review status and release gating (FR-022, FR-023, FR-025)

- **Decision**: Each chapter has `review: { status: "concept" | "reviewed", aiDrafted, reviewer,
  date, reviewerLevel }`. Reviewed chapters need a reviewer, a date, and for B2+ a reviewer level of
  at least C1 (validator rule). The importer imports concept chapters only when
  `LANGAPP_INCLUDE_CONCEPT=1`, which the desktop app sets in development builds and never in an
  installed app; the API marks them `concept: true` and the UI shows a "Concept" mark.
- **Changed 2026-12-26**: a third status `ai-checked` (needs a date, no reviewer) for personal use.
  These chapters are imported in every build; the API marks them `aiChecked: true`, the UI shows
  "AI-gecontroleerd", and `content:check-release` prints a note. `reviewed` stays for people only.
- **Rationale**: one switch, decided by the build type, keeps unreviewed content out of releases
  without a separate content branch.
- **Alternatives**: separate draft folder (content would move on review; diffs harder to follow).

## C6. Sources and licences (FR-024)

- **Decision**: Each chapter has `sources: [{ id, name, author?, url, licence }]`; any item reused
  from a source carries `sourceId`. Allowed licences (schema enum): `CC0-1.0`, `CC-BY-2.0-FR`,
  `CC-BY-4.0`, `CC-BY-SA-4.0` (the derived item is then CC-BY-SA too), `public-domain`. "NC" and
  unknown licences are rejected. The app's "Bronnen" screen lists all sources of a course plus the
  software and voice/model licences the app ships with.
- **Tatoeba**: sentences are CC-BY 2.0 FR (some CC0); attribution names Tatoeba and the sentence
  number. Tatoeba audio has mixed licences; we generate our own audio with Piper instead.
- **Instituto Cervantes Plan Curricular**: used as a reference for what each level covers
  (chapters cite its inventory sections, e.g. `PCIC A1 Gramática 6.1`); none of its text is copied.

## C7. Audio for lessons (FR-005, FR-006)

- **Decision**: `npm run content:audio` (001, Piper TTS) is extended to vocabulary words, their
  example sentences, grammar examples, and texts. Dialogues use a Spanish Piper voice with two
  speakers (or two voices) so speakers are distinguishable; the voice per speaker is set in the
  chapter's text. Voice licences are checked and listed on the "Bronnen" screen. Audio lives under
  `audio/<level>/<chapter-slug>/` (served by the existing read-only audio route).
- **Rationale**: same pipeline as 001; offline; consistent quality.

## C8. Learner data: chapter progress and sessions (FR-008–FR-012)

- **Decision**: New collection `ChapterProgress` (one document per course and chapter, created on
  first open). `Session` gains `kind: "chapter" | "mixed"` and `chapterId`. A chapter session draws
  up to 20 of the chapter's exercises, mixing all four skills and preferring exercises the learner
  has not seen yet; completing it updates the chapter's best score. A chapter is finished when all
  three lesson parts are opened and the best chapter-session score is ≥ 70% (FR-010).
- **Chapter round**: one chapter session is a "round" in the sense of FR-010; a chapter with 40
  exercises gives at least two different rounds.
- **Rationale**: reuses the 001 session engine (selection, checking, scoring, speech, explanations,
  resume) instead of a second exercise flow; sessions stay ≤ 20 exercises (001 data model), so a
  40-exercise chapter gives at least two different rounds.

## C9. Mixed practice and vocabulary review (FR-013–FR-015)

- **Decision**:
  - Mixed sessions draw from exercises of opened chapters, ≥ 50% from the two most recently opened
    chapters (selection rule in the session service); without opened chapters, 001 behaviour.
  - `ReviewItem` gains `kind: "exercise" | "vocabulary"` and `itemId`; the unique key becomes
    `{courseId, kind, itemId}` (existing items migrate to `kind: "exercise"`, `itemId =
    exerciseId`).
  - Opening a chapter's vocabulary creates one new FSRS card per word, first due **one day later**
    (not immediately), so a chapter's 30–40 words do not flood the next session.
  - A due vocabulary item is shown as a generated recall exercise: "Wat is het Spaans voor
    *familie*?" → type `la familia`; a missing article on a noun is "almost". It is generated from
    the vocabulary data at runtime (no AI), so it is still content as data.
  - Review in a session stays ≤ 30% (001), filled with due mistake and vocabulary items, most
    overdue first, only from opened chapters.
- **Algorithm** (constitution III): FSRS via `ts-fsrs` 6.0.1, desired retention 0.90, no fuzz —
  unchanged from 001; vocabulary cards use the same parameters.

## C10. Placement test → starting chapter (FR-016, FR-017, SC-005)

- **Decision**: The staircase (001 R8) decides the level as before. Then, if that level has
  chapters and fewer than 8 blocks were used, one extra **chapter probe** block asks one placement
  item per chapter of that level, in chapter order (up to 10 items; skills rotate). The starting
  chapter is the first chapter whose probe item was not answered correctly; if all are correct, the
  first chapter of the next level (or the last chapter at C2). If 8 blocks were used, the start is
  chapter 1 of the recommended level. Exercises marked `placement: true` need a chapter, so each
  chapter should have at least one placement item (validator warning otherwise).
- **Rationale**: the level blocks cannot tell chapters apart (6 items for ~10 chapters); one
  targeted block does, within the 8-block, ~25-minute budget of 001.
- **Alternatives**: infer the chapter from the level blocks only (too coarse); a second full test
  per level (too long).

## C11. Screens

- **Decision**: New screens: **Cursusoverzicht** (levels with chapter lists and statuses, next step
  highlighted), **Hoofdstuk** (React Aria `Tabs`: Uitleg, Woorden, Tekst, Oefenen; opening a tab
  marks that part opened), **Bronnen**. The home screen gets "Verder met hoofdstuk …" as the main
  action next to "Gemengd oefenen" and "Cursusoverzicht". Placement result shows the starting
  chapter. All existing screens keep working.
- **Accessibility**: tabs are keyboard-operable (arrow keys); audio buttons per word have accessible
  names ("Uitspraak van la familia afspelen"); dialogue lines are a list with speaker names; the
  translation toggle is a switch; every audio item has its text shown (transcript).

## C12. Writing A1 (scope at release)

- **Decision**: A1 is written as 10 chapters following PCIC A1 (e.g. kennismaken, getallen en
  tijd, familie, wonen, eten en drinken, dagelijks leven, de stad, winkelen, vrije tijd, reizen),
  each ≥ 30 words and ≥ 40 exercises. Drafts are written with Claude in this repository (no runtime
  AI), validated and statistic-checked, then reviewed by a fluent speaker arranged by the project
  owner; review status is set per chapter. A content task list per chapter keeps the work
  reviewable. A `content:new-chapter` script creates an empty chapter file with all required parts.
- **Rationale**: SC-002; drafting with AI is fast, review keeps quality (FR-022–FR-023).
