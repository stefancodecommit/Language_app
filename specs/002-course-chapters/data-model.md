# Data Model: Structured courses with chapters (002)

Extends [001 data model](../001-multilingual-learning-core/data-model.md). Unchanged entities are
not repeated. Content collections are rebuilt from content files at import; learner collections
are kept.

## Content collections

### Course (changed)

| Field | Type | Rules |
|---|---|---|
| `formatVersion` | `1 \| 2` | 2 when any level has chapters |
| `levels` | Level[] | levels with content (chapters or a v1 level file) |
| `chapterLevels` | Level[] | levels whose content is chapters (C1) |
| `targets` | per level `{ chapters, wordsPerChapter, exercisesPerChapter, minSkillShare, minSpeakingShare? }` | from `targets.json` (C4); used by statistics only |

### Chapter (new)

| Field | Type | Rules |
|---|---|---|
| `_id` | string | `<courseId>.<level>.<slug>`, slug `[a-z0-9-]+`; stable across content updates (C1) |
| `courseId`, `level` | CourseId, Level | must match the file's folder |
| `number` | int ≥ 1 | position within the level; unique per level; may change |
| `title` | string (nl) | topic, e.g. "Familie" |
| `goal` | string (nl) | can-do statement, e.g. "Je kunt vertellen wie er in je familie zijn" |
| `cefr` | string | CEFR descriptor reference, e.g. `A1 Spoken interaction: …` |
| `curriculum` | string[] | covered Plan Curricular items, e.g. `PCIC A1 Gramática 6.1` (FR-002) |
| `lesson.grammar` | `{ title, blocks: Block[] }` | blocks: `p`, `list`, `table`, `example {target, translation, audio}`, `tip`; ≤ ~400 words (FR-004, C2) |
| `lesson.vocabulary` | VocabularyItem[] | ≥ target words per chapter (FR-021) |
| `lesson.text` | `{ kind: "dialogue" \| "text", title, lines: { speaker?, text, translation }[], audio, glossary?: { word, meaning }[] }` | audio and translation required (FR-006) |
| `review` | `{ status: "concept" \| "ai-checked" \| "reviewed", aiDrafted: boolean, reviewer?, reviewerLevel?, date? }` | ai-checked needs date, no reviewer; reviewed needs reviewer + date; B2+ needs reviewerLevel ≥ C1 (C5) |
| `sources` | Source[] | every `sourceId` used in the chapter must be listed (C6) |
| `concept` | boolean | derived: `review.status === "concept"`; only imported with `LANGAPP_INCLUDE_CONCEPT=1` |
| `aiChecked` | boolean | derived: `review.status === "ai-checked"`; the app shows it (FR-022) |

Index: `{ courseId, level, number }`.

### VocabularyItem (new, embedded in Chapter and indexed for review)

| Field | Type | Rules |
|---|---|---|
| `id` | string | `<chapterId>.v.<3 digits>`, unique in the course |
| `term` | string | target form; nouns with article (`la familia`) |
| `partOfSpeech` | `noun \| verb \| adjective \| adverb \| phrase \| other` | |
| `gender` | `m \| f \| mf` | nouns only |
| `meaning` | string (nl) | Dutch meaning |
| `example` | `{ text, translation, audio }` | example sentence (FR-005) |
| `audio` | string | audio of the term |
| `forms` | string[] | inflected forms used in the course, for the known-words check (C3) |
| `sourceId` | string? | when reused |

### Exercise (changed)

| Field | Type | Rules |
|---|---|---|
| `_id` | string | v1: `<course>.<level>.<r\|w\|l\|s>.<4 digits>`; v2: `<chapterId>.<r\|w\|l\|s>.<3 digits>` |
| `chapterId` | string \| null | set for chapter exercises; null for v1 level exercises |
| `sourceId` | string? | when reused |

All other fields as in 001.

### Source (new, embedded in Chapter)

| Field | Type | Rules |
|---|---|---|
| `id` | string | unique within the chapter |
| `name` | string | e.g. "Tatoeba" |
| `author` | string? | when the licence requires it |
| `url` | string | link to the source item |
| `licence` | `CC0-1.0 \| CC-BY-2.0-FR \| CC-BY-4.0 \| CC-BY-SA-4.0 \| public-domain` | others rejected (C6) |

## Learner collections

### ChapterProgress (new)

| Field | Type | Rules |
|---|---|---|
| `_id` | ObjectId | |
| `courseId`, `chapterId` | CourseId, string | unique together |
| `status` | `in-progress \| finished \| skipped` | "not started" = no document |
| `partsOpened` | `{ grammar: Date?, vocabulary: Date?, text: Date? }` | set when the part's tab is opened |
| `bestScore` | % \| null | best overall score of a completed chapter session |
| `sessions` | int | completed chapter sessions |
| `skippedByPlacement` | ObjectId \| null | placement test that skipped it (status `skipped`) |
| `startedAt`, `finishedAt` | Date, Date \| null | |

Index: `{ courseId, chapterId }` unique, `{ courseId, status }`.

### Session (changed)

| Field | Type | Rules |
|---|---|---|
| `kind` | `chapter \| mixed` | existing sessions: `mixed` |
| `chapterId` | string \| null | set for `chapter` |

### ReviewItem (changed)

| Field | Type | Rules |
|---|---|---|
| `kind` | `exercise \| vocabulary` | existing items: `exercise` (migration) |
| `itemId` | string | exercise id or vocabulary id; existing: `= exerciseId` |
| `chapterId` | string \| null | for selection from opened chapters |

Unique index: `{ courseId, kind, itemId }` (replaces `{ courseId, exerciseId }`).

### PlacementTest (changed)

| Field | Type | Rules |
|---|---|---|
| `blocks[].kind` | `level \| chapter-probe` | probe block: one item per chapter (C10) |
| `recommendedChapterId` | string \| null | set on completion when the level has chapters |
| `chosenChapterId` | string \| null | what the learner accepted or picked |

## State transitions

**ChapterProgress**: (none) → `in-progress` (any part or chapter session opened) → `finished`
(all three parts opened and `bestScore ≥ 70`). (none) or `in-progress` → `skipped` (placement
accepted with a later starting chapter); `skipped` → `in-progress` → `finished` when studied.
`finished` never goes back.

**Next step** (derived): the first chapter, in level and number order, whose status is not
`finished` or `skipped`.

**Level suggestion** (replaces 001 for chapter levels): when the last chapter of the learner's
current level becomes `finished` and every chapter of that level is `finished` or `skipped`,
suggest the next level.

**Vocabulary review item**: created when the vocabulary part is first opened; FSRS card due
`openedAt + 1 day` (C9); updated after every recall exercise with the 001 rating mapping.

## Derived views

- **Vocabulary first-review accuracy** (SC-004): per course, the share of vocabulary review items
  whose first review was answered correctly, also per chapter; `null` without reviews. Added to the
  001 progress view as `vocabularyFirstReviewAccuracy`.
- **Course overview**: per level: chapters (id, number, title, goal, status, concept), finished
  count, `nextChapterId`.
- **Export / delete** (001 FR-024): now also all `ChapterProgress` documents.
