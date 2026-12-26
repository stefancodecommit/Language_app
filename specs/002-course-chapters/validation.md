# Validation — 002-course-chapters

Automated results are from 2026-12-26 (development build, fake speech recognition and explanations).
Empty cells still have to be filled in by a person.

## Release gate for SC-002 (T082)

| Check | Target | Result |
|---|---|---|
| `npm run content:validate` | 0 errors | 0 errors, 0 warnings |
| A1 chapters | 10 | 10 |
| Words per chapter | ≥ 30 | 32–42 |
| Exercises per chapter | ≥ 40, ≥ 20% per skill | 40, 25% per skill |
| Reviewed or AI-checked chapters | 10 of 10 | 10 AI-checked, 0 reviewed by a person (personal use, FR-022) |

## Review of A1 (T081)

Per chapter: is the Spanish correct and natural, is the Dutch correct, is all grammar introduced in
this or an earlier chapter (FR-019), are other correct answers accepted, does the audio sound right?
Then set `review` in the chapter file.

AI check on 2026-12-26 (not a review by a person): all texts, explanations and exercises read and
corrected; the sound of the audio could not be judged. The table is for a review by a person, which is
needed before the app is shared with others.

| # | Chapter | Reviewer | Date | Corrections |
|---|---|---|---|---|
| 1 | Kennismaken | | | |
| 2 | Getallen en tijd | | | |
| 3 | Familie | | | |
| 4 | Wonen | | | |
| 5 | Eten en drinken | | | |
| 6 | Dagelijks leven | | | |
| 7 | De stad | | | |
| 8 | Winkelen | | | |
| 9 | Vrije tijd | | | |
| 10 | Reizen | | | |

## Placement study for SC-005 (T088)

Ten learners whose starting chapter a Spanish teacher has assessed take the placement test. Target:
the same or an adjacent chapter for at least 8 of 10. Use a number per learner, not a name.

| Learner | Teacher's chapter | Recommended chapter | Same or adjacent? |
|---|---|---|---|
| 1 | | | |
| 2 | | | |
| 3 | | | |
| 4 | | | |
| 5 | | | |
| 6 | | | |
| 7 | | | |
| 8 | | | |
| 9 | | | |
| 10 | | | |

## Manual run of quickstart.md W1–W12 (T089)

On the installed app (`npm run package:linux`, possible since A1 is AI-checked), with real models.

| # | Scenario | Automated test | Automated | Manual result |
|---|---|---|---|---|
| W1 | Lesson parts, audio, translation | `e2e/us1-chapter.spec.ts` | ✅ | Orca reads Spanish with a Spanish voice: |
| W2 | Finish a chapter | `e2e/us1-chapter.spec.ts` | ✅ | |
| W3 | Unopened part | `e2e/us1-chapter.spec.ts` | ✅ | |
| W4 | Overview, next step, later chapter | `e2e/us2-overview.spec.ts`, `course-overview.test.tsx` | ✅ | |
| W5 | Level-up after all A1 chapters | server integration tests | ✅ | |
| W6 | Mixed session with words to review | `e2e/us3-mixed-review.spec.ts` | ✅ | |
| W7 | Placement recommends A1 · 7 | `e2e/us4-placement-chapter.spec.ts` | ✅ | |
| W8 | Broken chapter reported and hidden | `e2e/us5-content.spec.ts` | ✅ | |
| W9 | Statistics | `stats.test.ts`, `e2e/us5-content.spec.ts` | ✅ (10/10 AI-checked, 0 reviewed) | |
| W10 | "Bronnen" | `e2e/us5-content.spec.ts` | ✅ | |
| W11 | Installed app shows only reviewed and AI-checked chapters | `e2e/us5-content.spec.ts` (switch off, not installed) | partly | |
| W12 | Offline, keyboard, screen reader, 200% zoom | `e2e/offline.spec.ts`, `e2e/a11y.spec.ts` | ✅ except the screen reader | Orca: |

## Found while validating (fixed)

- The play button of example sentences had a spoken name without its visible text (WCAG 2.5.3).
- A learner who started through the course overview was treated as new on the home screen, even after
  finishing chapter 1.
- The validator accepted source addresses other than `https://`.
