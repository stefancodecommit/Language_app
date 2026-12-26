# Taal App

A desktop app for Dutch speakers learning other languages. It runs entirely on your own
computer: lessons, speech recognition and mistake explanations all work offline, and your
progress never leaves your machine.

**First release:** Dutch → Spanish, levels A1–C2. Portuguese, French, Hungarian and Japanese
follow later as content-only additions.

## What it does

- **Mixed practice sessions** with reading, writing, listening and speaking exercises, instant
  feedback and a score per skill.
- **Placement test** that adapts to your answers and recommends a starting level.
- **Mistake explanations** in Dutch from an AI model that runs locally.
- **Progress tracking** with spaced-repetition review of earlier mistakes.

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
npm run eval:explanations   # 50 real mistakes through the local AI → review sheet (SC-003, SC-004)
npm run eval:speech         # labelled recordings through speech recognition (SC-008)
npm run eval:perf           # startup, feedback, explanation and speech timings
npm run package:linux       # AppImage and .deb in apps/desktop/release/
                            # (fails until every chapter of a level in release is reviewed)
```

Full setup, test commands and validation scenarios:
[specs/001-multilingual-learning-core/quickstart.md](specs/001-multilingual-learning-core/quickstart.md).

## How this project is built

This project uses [Spec Kit](https://github.com/github/spec-kit) for spec-driven development.
The rules every feature follows are in [.specify/memory/constitution.md](.specify/memory/constitution.md);
each feature's spec, plan and task list live under [specs/](specs/).
