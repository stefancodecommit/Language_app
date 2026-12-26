# Quickstart & validation: Structured courses with chapters (002)

Prerequisites, setup and commands as in [001 quickstart](../001-multilingual-learning-core/quickstart.md).
Content commands: `npm run content:validate`, `npm run content:stats`, `npm run content:audio`,
`npm run content:new-chapter -- <level> <slug>`.

## Validation scenarios

| # | Story | Scenario | Expected |
|---|---|---|---|
| W1 | US1 | Fresh install, open Spaans → A1 chapter 1, open Uitleg, Woorden (play 3 words), Tekst (play, show translation) | All parts show; audio plays; translation toggles; target-language text is read with Spanish pronunciation by a screen reader |
| W2 | US1 | Do chapter 1's exercises, score ≥ 70% | Summary shows "Hoofdstuk afgerond"; overview marks it finished; chapter 2 offered |
| W3 | US1 | Do chapter 1's exercises without opening the Tekst tab | Not finished; the app points to the unopened part |
| W4 | US2 | Overview after W2; open a B1 chapter directly (development build with concept content, or after B1 exists) | Statuses correct; next step = chapter 2; later chapter opens with a "eerdere hoofdstukken eerst" note |
| W5 | US2 | Finish all A1 chapters (test data) | Level-up suggestion to A2 |
| W6 | US3 | Study A1 chapters 1–2 only, start a mixed session on a later (simulated) day | All exercises from chapters 1–2; due words appear as recall exercises marked "Herhaling" |
| W7 | US4 | Placement: right on everything up to A1 chapter 6, wrong after | Starting chapter A1 · 7 (or the first chapter whose probe item was missed); earlier chapters "overgeslagen" |
| W8 | US5 | Remove one word's audio and add a source with licence "CC-BY-NC" | Validator names file, chapter, item for both; chapter not shown; other chapters fine |
| W9 | US5 | `npm run content:stats` | Per level: chapters, words, exercises per skill against targets; A1 meets all targets, 10/10 reviewed or AI-checked |
| W10 | US5 | Open "Bronnen" | Tatoeba (and any other source) with licence; software, voice and model licences |
| W11 | All | Installed app (AppImage) | Only reviewed and AI-checked chapters visible, the latter marked "AI-gecontroleerd"; no "Concept" marks |
| W12 | All | Offline, keyboard only, screen reader, 200% zoom through W1–W2 | Fully usable; axe clean |
