# Contract: Course Content Format, version 2 (chapters)

**Feature**: [../spec.md](../spec.md) | **Data model**: [../data-model.md](../data-model.md) |
**Version 1**: [001 content format](../../001-multilingual-learning-core/contracts/content-format.md)

The contract between content authors and the app (constitution IV). Version 2 adds chapters;
version-1 level files keep working for levels without chapters. The authoritative schema is the Zod
schema in `packages/shared/src/content/`, exported as `content/schema.json`.

## Folder layout

```text
content/nl-es/
├── manifest.json            # formatVersion 2
├── targets.json             # content targets per level (C4)
├── lexicon.json             # basic words that are always "known" (C3)
├── A1/                      # a level with chapters
│   ├── 01-kennismaken.json
│   ├── 02-getallen-en-tijd.json
│   └── …
├── B1.json                  # a level without chapters yet (format 1 level file)
└── audio/
    └── A1/kennismaken/
        ├── v001.ogg  v001-ex.ogg   # word and its example sentence
        ├── g01.ogg                 # grammar example
        ├── text.ogg                # the text or dialogue
        └── l001.ogg  s001.ogg      # listening and speaking exercises
```

## Chapter file (`A1/03-familie.json`, shortened)

```json
{
  "formatVersion": 2,
  "id": "nl-es.A1.familie",
  "courseId": "nl-es",
  "level": "A1",
  "number": 3,
  "title": "Familie",
  "goal": "Je kunt vertellen wie er in je familie zijn en hoe oud ze zijn.",
  "cefr": "A1 Gesprekken: eenvoudige vragen over personen stellen en beantwoorden",
  "curriculum": ["PCIC A1 Gramática 6.1 (posesivos átonos)", "PCIC A1 Nociones específicas 2.4 (familia)"],
  "review": { "status": "concept", "aiDrafted": true },
  "sources": [
    { "id": "t1", "name": "Tatoeba", "url": "https://tatoeba.org/nl/sentences/show/123456", "licence": "CC-BY-2.0-FR" }
  ],
  "lesson": {
    "grammar": {
      "title": "Bezit: mi, tu, su",
      "blocks": [
        { "type": "p", "text": "Met {{mi}}, {{tu}} en {{su}} zeg je van wie iets is." },
        { "type": "table", "head": ["Nederlands", "Spaans"], "rows": [["mijn", "{{mi / mis}}"], ["jouw", "{{tu / tus}}"]] },
        { "type": "example", "target": "Mi hermana se llama Ana.", "translation": "Mijn zus heet Ana.", "audio": "audio/A1/familie/g01.ogg" },
        { "type": "tip", "text": "Bij meervoud krijgt het bezittelijk woord een -s: {{mis padres}}." }
      ]
    },
    "vocabulary": [
      {
        "id": "nl-es.A1.familie.v.001",
        "term": "la madre",
        "partOfSpeech": "noun",
        "gender": "f",
        "meaning": "de moeder",
        "forms": ["madre", "madres"],
        "audio": "audio/A1/familie/v001.ogg",
        "example": { "text": "Mi madre es profesora.", "translation": "Mijn moeder is lerares.", "audio": "audio/A1/familie/v001-ex.ogg" }
      }
    ],
    "text": {
      "kind": "dialogue",
      "title": "Fotos de familia",
      "audio": "audio/A1/familie/text.ogg",
      "lines": [
        { "speaker": "Lucía", "text": "¿Quién es este chico?", "translation": "Wie is die jongen?" },
        { "speaker": "Pablo", "text": "Es mi hermano. Tiene doce años.", "translation": "Dat is mijn broer. Hij is twaalf." }
      ]
    }
  },
  "exercises": [
    {
      "id": "nl-es.A1.familie.w.001",
      "skill": "writing",
      "type": "translate",
      "instruction": "Vertaal naar het Spaans.",
      "prompt": { "text": "Mijn moeder heet Carmen." },
      "answers": ["Mi madre se llama Carmen."],
      "grammarTags": ["posesivos"],
      "placement": true
    }
  ]
}
```

Exercise fields are those of version 1 (001 contract), with ids `<chapterId>.<r|w|l|s>.<3 digits>`.

## targets.json

```json
{
  "A1": { "chapters": 10, "wordsPerChapter": 30, "exercisesPerChapter": 40, "minSkillShare": 0.2 },
  "C1": { "chapters": 12, "wordsPerChapter": 40, "exercisesPerChapter": 40, "minSkillShare": 0.2, "minSpeakingShare": 0.1 }
}
```

## Validation rules (version 2, in addition to version 1 rules 1–7)

8. A chapter file's `courseId`, `level` and folder agree; `id` is `<courseId>.<level>.<slug>`;
   `number` is unique within the level; ids of words and exercises start with the chapter id.
9. `lesson.grammar`, `lesson.vocabulary` (≥ 1 item) and `lesson.text` (with `audio` and a
   `translation` on every line) are present; every audio file exists.
10. The chapter has exercises for all four skills.
11. `review.status = "reviewed"` needs `reviewer` and `date`; for B2–C2 also `reviewerLevel` C1 or
    C2.
    `"ai-checked"` needs `date` and has no `reviewer`; the app shows such chapters as
    "AI-gecontroleerd".
12. Every `sourceId` refers to a source of the chapter; every source has an allowed licence.
13. **Warnings** (reported, do not fail the import): target-language words not known from this or
    an earlier chapter's vocabulary `forms` or `lesson.grammar.forms` (optional: new forms of
    earlier words, such as "comido"), the course `lexicon.json` or the text's `glossary`
    (C3); a chapter without a placement item; a chapter below its level's targets.
14. Errors are reported as in rule 7, with chapter and item, e.g.
    `nl-es/A1/03-familie.json › nl-es.A1.familie.v.001 › audio: file not found`. A chapter with an
    error is not imported; the rest of the course is (a broken level-1 file still fails its course,
    as in 001).
15. Concept chapters are imported only when `LANGAPP_INCLUDE_CONCEPT=1` (development builds).
16. An upper-case `TODO` in any text is an error: a placeholder of `content:new-chapter` that was
    not filled in.

## Voices (`voices.json`, optional)

Used by `content:audio`: `voices` (name → Piper voice, speaker number, licence and URL), `default`
for everything except dialogues, and `dialogue`: the voices that speakers get in turn, in order of
appearance. A chapter can choose instead with `lesson.text.voices`, e.g. `{ "Ana": "vrouw" }`.
`files` (optional) sets the voice of single audio files, e.g. `{ "audio/A1/familie/l003.ogg": "vrouw" }`
when a listening question is about a woman.
Each voice is also listed in `apps/server/src/config/licences.json` for the "Bronnen" screen.

## Compatibility

- Version-1 level files remain valid for levels without chapters.
- Learner data from 001 keeps working: review items migrate to `kind: "exercise"`.
