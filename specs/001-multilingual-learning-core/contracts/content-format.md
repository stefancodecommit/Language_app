# Contract: Course Content Format

**Feature**: [../spec.md](../spec.md) | **Data model**: [../data-model.md](../data-model.md)

This is the contract between content authors and the app (constitution IV). A new course is
added by creating a folder that follows this format — no code change. The authoritative schema
is the Zod schema in `packages/shared/src/content/schema.ts`, also exported as
`content/schema.json`.

> **Version 2**: chapters (lessons, vocabulary, texts, sources, review status) are described in
> [002 content-format.md](../../002-course-chapters/contracts/content-format.md). This document
> (version 1) still applies to level files such as `A2.json` and to the manifest; a level folder with
> chapters (`A1/`) takes the place of its level file.

## Folder layout

```text
content/
├── schema.json                 # generated JSON Schema (for editors and validation)
└── nl-es/                      # <source>-<target>
    ├── manifest.json
    ├── A1.json … C2.json       # one file per level that has content
    └── audio/
        └── A1/nl-es.A1.l.0001.ogg
```

## manifest.json

```json
{
  "formatVersion": 1,
  "courseId": "nl-es",
  "sourceLang": "nl",
  "targetLang": "es",
  "name": "Spaans",
  "scriptDirection": "ltr",
  "speechLanguage": "es",
  "contentVersion": "2026.12.0",
  "levels": ["A1", "A2", "B1", "B2", "C1", "C2"]
}
```

Optional `numberWords`: a list in which item n holds the ways to say n, e.g.
`[["cero"], ["uno", "una", "un"], ["dos"]]`. Speech recognition often writes numbers as digits
("Tengo 30 años"); the app reads them as these words before it checks a spoken answer.

## Level file (`A1.json`)

```json
{
  "formatVersion": 1,
  "courseId": "nl-es",
  "level": "A1",
  "exercises": [
    {
      "id": "nl-es.A1.w.0001",
      "skill": "writing",
      "type": "translate",
      "instruction": "Vertaal naar het Spaans.",
      "prompt": { "text": "Ik ben student." },
      "answers": ["Soy estudiante."],
      "acceptAlso": ["Yo soy estudiante."],
      "grammarTags": ["ser", "present"],
      "placement": true
    },
    {
      "id": "nl-es.A1.l.0001",
      "skill": "listening",
      "type": "multiple-choice",
      "instruction": "Luister. Hoe laat is het?",
      "prompt": { "audio": "audio/A1/nl-es.A1.l.0001.ogg" },
      "transcript": "Son las tres y media.",
      "choices": ["3:30", "3:15", "2:30"],
      "answers": ["3:30"],
      "grammarTags": ["time"],
      "placement": true
    },
    {
      "id": "nl-es.A1.s.0001",
      "skill": "speaking",
      "type": "speak",
      "instruction": "Zeg in het Spaans: Goedemorgen, hoe gaat het?",
      "prompt": { "text": "Goedemorgen, hoe gaat het?", "audio": "audio/A1/nl-es.A1.s.0001.ogg" },
      "transcript": "Buenos días, ¿qué tal?",
      "answers": ["Buenos días, ¿qué tal?"],
      "acceptAlso": ["Buenos días, ¿cómo estás?"],
      "grammarTags": ["greetings"],
      "placement": false
    }
  ]
}
```

## Validation rules (enforced at import)

1. Files are UTF-8 JSON; all strings are NFC-normalised on import.
2. `formatVersion` must be a version the app supports (currently `1`).
3. `courseId` and `level` in each level file must match the manifest and file name.
4. `id` is unique across the course and matches `<courseId>.<level>.<r|w|l|s>.<4 digits>`.
5. Field rules per `skill`/`type` as in [data-model.md → Exercise](../data-model.md#exercise),
   including: listening and speaking have `prompt.audio` and `transcript`; multiple-choice has
   2–6 `choices` and its `answers` are all in `choices`.
6. Every referenced audio file exists.
7. The import fails as a whole for a course if any rule fails. The error lists file, exercise
   `id` and field, e.g. `nl-es/A1.json › nl-es.A1.l.0001 › prompt.audio: file not found`. Other
   courses keep working.

## Compatibility

- Adding fields is a minor change: the app ignores unknown fields.
- Renaming or removing fields, or changing their meaning, needs `formatVersion` 2 and a
  migration note.
