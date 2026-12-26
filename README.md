# Taal App

A desktop app for Dutch speakers learning other languages. It runs entirely on your own
computer: lessons, speech recognition and mistake explanations all work offline, and your
progress never leaves your machine.

**First release:** Dutch → Spanish, levels A1–C2. Portuguese, French, Hungarian and Japanese
follow later as content-only additions.

**Content status:** Spanish A1 is written as ten chapters, checked by AI but not yet by a person;
A2–C2 have 20 sample exercises each. AI-checked chapters are marked "AI-gecontroleerd";
chapters marked "Concept" are left out of the installed app. Have a fluent speaker review the chapters
before you share the app.

## What it does

- **Courses in chapters**: a grammar explanation in Dutch, new words and a text or dialogue with
  audio, and exercises. The course overview shows what is finished and what comes next.
- **Mixed practice sessions** from the chapters you have opened, with reading, writing, listening and speaking exercises, instant
  feedback and a score per skill.
- **Placement test** that adapts to your answers and recommends a starting level
  and chapter.
- **Mistake explanations** in Dutch from an AI model that runs locally.
- **Progress tracking** with spaced-repetition review of earlier mistakes and learned words.

## Prerequisites

- Node.js 24 or newer (`nvm install` uses the version in `.nvmrc`)
- Git, a C/C++ compiler and `uv` (to build the speech recogniser)
- At least 8 GB of RAM and ~5 GB of free disk space

## Getting started

```bash
npm install
npm run fetch:binaries   # MongoDB + whisper.cpp for this platform, checksum-verified
npm test
npm run dev
```

## Other commands

```bash
npm run test:e2e            # build, then drive the real app (Electron) with Playwright
npm run lint && npm run typecheck
npm run content:validate    # check the course files (content/)
npm run content:audio       # generate missing audio with Piper TTS (voices: voices.json)
npm run content:stats       # chapters, words and exercises per level, against targets.json
npm run content:new-chapter -- A1 familie   # start the next chapter, with TODO placeholders
npm run content:review      # review/nl-es-A1.html: all texts and audio of a level, for the reviewer
npm run eval:explanations   # 50 real mistakes through the local AI → review sheet (SC-003, SC-004)
npm run eval:speech         # labelled recordings through speech recognition (SC-008)
npm run eval:perf           # startup, chapter, feedback, explanation and speech timings
npm run package:linux       # AppImage and .deb in apps/desktop/release/
                            # (fails until every chapter of a level in release is reviewed or AI-checked)
```

Full setup, test commands and validation scenarios:
[specs/001-multilingual-learning-core/quickstart.md](specs/001-multilingual-learning-core/quickstart.md)
and, for chapters, [specs/002-course-chapters/quickstart.md](specs/002-course-chapters/quickstart.md).
How to write a chapter: [specs/002-course-chapters/contracts/content-format.md](specs/002-course-chapters/contracts/content-format.md).

## How this project is built

This project uses [Spec Kit](https://github.com/github/spec-kit) for spec-driven development.
The rules every feature follows are in [.specify/memory/constitution.md](.specify/memory/constitution.md);
each feature's spec, plan and task list live under [specs/](specs/).
