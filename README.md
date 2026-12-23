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

Full setup, test commands and validation scenarios:
[specs/001-multilingual-learning-core/quickstart.md](specs/001-multilingual-learning-core/quickstart.md).

## How this project is built

This project uses [Spec Kit](https://github.com/github/spec-kit) for spec-driven development.
The rules every feature follows are in [.specify/memory/constitution.md](.specify/memory/constitution.md);
each feature's spec, plan and task list live under [specs/](specs/).
