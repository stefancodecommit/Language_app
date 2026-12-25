# Implementation Plan: Structured courses with chapters

**Branch**: `002-course-chapters` | **Date**: 2026-12-25 | **Spec**: [spec.md](./spec.md)

**Note**: This template is filled in by the `/speckit-plan` command; its definition describes the execution workflow.

## Summary

Each course becomes a structured path from A1 to C2: per level an ordered list of chapters, each
with a lesson that teaches (grammar in Dutch, vocabulary with audio, a text or dialogue) followed
by exercises in all four skills. The learner sees a course overview with chapter progress, can
open any chapter, practises a chapter as a 001-style session, and keeps everything alive through
mixed sessions and FSRS review of both mistakes and vocabulary. The placement test adds one
chapter-probe block to recommend a starting chapter. Content moves to format version 2 (one JSON
file per chapter, stable slug ids), with a validator, statistics against per-level targets, review
status that keeps concept chapters out of releases, and recorded sources and licences. In scope at
release: the structure, the tools, and all of Spanish A1 (10 reviewed chapters). Design:
[research.md](./research.md).

## Technical Context

**Language/Version**: TypeScript 6.0 on Node.js 24+ (Electron 45 ships Node 24) — unchanged from 001

**Primary Dependencies**: as 001 (Electron, Express 5, Mongoose 9, React 19, React Aria Components,
TanStack Query, Zod 4, ts-fsrs, node-llama-cpp, whisper.cpp, Piper TTS). **No new runtime
dependencies**: tabs, switches and lists come from React Aria Components; FSRS, audio and checking
are reused.

**Storage**: local MongoDB (001). New collection `ChapterProgress`; `Session`, `ReviewItem` and
`PlacementTest` gain fields; `ReviewItem` gets a one-time migration (`kind: "exercise"`).

**Testing**: Vitest (unit, integration against mongodb-memory-server, component tests with
Testing Library + vitest-axe), Playwright driving the built Electron app (001 R11), test-first.

**Target Platform**: Linux desktop first (AppImage, .deb), Windows/macOS later (001).

**Project Type**: desktop-app (Electron shell + local Express API + React UI, npm workspaces).

**Performance Goals**: any chapter part opens within 2 s (SC-006); answer feedback stays < 2 s
(001); content import of a full A1 (10 chapters, ~1,000 audio files) adds < 2 s to startup.

**Constraints**: fully offline (001 SC-009); no AI at runtime for lesson content (FR-025); concept
chapters never in an installed app; WCAG 2.2 AA including language of parts (3.1.2) for Spanish
inside Dutch text.

**Scale/Scope**: 1 learner per install; content format for all courses; Spanish A1 = 10 chapters,
≥ 300 words, ≥ 400 exercises, ~1,000 audio files; ~70 chapters for A1–C2 eventually (2,800+
exercises).

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | How this plan complies | Status |
|---|---|---|
| I. Local-First & Private | Lessons, audio and progress are local; no network use is added; chapter progress is included in export and delete (FR-012). AI drafting happens at authoring time in the repository, never in the app. | ✅ |
| II. Test-First | Each story gets failing tests first: schema/validator unit tests, import and API integration tests on a real test DB, component tests with axe, Playwright e2e per story; the 001 suites keep running. | ✅ |
| III. Learning-Science Driven | Methods named in the spec: explicit instruction, comprehensible input, active recall in four skills, spaced repetition. Algorithm: **FSRS (ts-fsrs 6.0.1), desired retention 0.90, no fuzz**, unchanged; vocabulary cards first due 1 day after study (C9). Effect measured by SC-004 (first-review accuracy of chapter words). | ✅ |
| IV. Multilingual Content as Data | Chapters, lessons, vocabulary, targets and basic word lists are content files with a versioned, validated schema (format 2, C1); adding a course or chapter needs no code. Lesson text is structured data with `{{…}}` language marking (C2); UTF-8/NFC as in 001. | ✅ |
| V. Accessibility | Tabs and switches from React Aria; target-language words get `lang`/`dir` (WCAG 3.1.2); every audio item shows its text; axe in component and e2e tests; keyboard and 200% zoom in e2e. | ✅ |
| Technology constraints | No new runtime dependency; simplest design: chapter sessions reuse the 001 session engine instead of a second exercise flow (C8). | ✅ |

**Post-design re-check (after Phase 1)**: still ✅. No deviations; Complexity Tracking empty.

## Project Structure

### Documentation (this feature)

```text
specs/002-course-chapters/
├── plan.md              # This file
├── research.md          # Phase 0: decisions C1–C12
├── data-model.md        # Phase 1: Chapter, VocabularyItem, Source, ChapterProgress, changes
├── quickstart.md        # Phase 1: validation scenarios W1–W12
├── contracts/
│   ├── content-format.md   # content format version 2
│   └── local-api.md        # API additions and changes
└── tasks.md             # Phase 2 (/speckit-tasks)
```

### Source Code (repository root)

```text
packages/shared/src/
├── content/
│   ├── schema.ts            # + format 2: chapter, lesson blocks, vocabulary, sources, targets
│   ├── folder.ts            # + chapter folders, warnings, concept filter
│   └── known-words.ts       # tokeniser and known-words check (C3)
└── api/
    ├── chapters.ts          # CourseOverview, ChapterView, ChapterProgressView, sources
    ├── sessions.ts          # + kind, chapter summary, recall exercise type
    └── placement.ts         # + recommended/chosen chapter

apps/server/src/
├── models/                  # chapter.ts, chapter-progress.ts; session, review-item, placement-test changed
├── services/
│   ├── content/import.ts    # import format 1 and 2, concept filter, review-item migration
│   ├── chapters/            # overview, chapter view, parts opened, progress rules, next step
│   ├── sessions/            # chapter sessions; mixed selection from opened chapters; recall items
│   ├── review/              # vocabulary cards (kind, first due +1 day)
│   ├── placement/           # chapter-probe block, starting chapter
│   └── data/                # chapter progress in export/delete
└── routes/                  # chapters.ts, sources.ts; sessions, placement changed

apps/web/src/
├── screens/                 # CourseOverview.tsx, Chapter.tsx (tabs), Sources.tsx; CourseSelect, Summary, PlacementResult changed
└── components/              # LessonBlocks.tsx ({{…}} rendering), VocabularyList.tsx, LessonText.tsx, Recall exercise

tools/content/
├── validate.ts              # format 2 rules and warnings
├── stats.ts                 # targets.json, per chapter
├── generate-audio.ts        # vocabulary, examples, texts; dialogue voices
└── new-chapter.ts           # chapter skeleton

content/nl-es/
├── manifest.json, targets.json, lexicon.json
├── A1/01-….json … 10-….json # the ten A1 chapters
└── audio/A1/<slug>/…

e2e/                         # us1-chapter, us2-overview, us3-mixed-review, us4-placement-chapter, us5-content
```

**Structure Decision**: same npm-workspaces layout as 001 (`apps/desktop`, `apps/server`,
`apps/web`, `packages/shared`, `tools/`, `content/`, `e2e/`); this feature adds files inside it
and no new workspace.

## Complexity Tracking

No constitution deviations.
