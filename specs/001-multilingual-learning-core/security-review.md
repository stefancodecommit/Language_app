# Security review — 001-multilingual-learning-core (T125)

**Date**: 2026-12-24 · **Scope**: desktop shell, local server, database, web UI, content and
model handling · **Basis**: constitution I (local-first, private), research R1–R3, R12.

## Confirmed

| Area | Check | Where |
|---|---|---|
| Electron | `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`; the page has no `require`/`process` (e2e smoke test) | `apps/desktop/src/main.ts` |
| Electron | Navigation is locked to the local server (`will-navigate`); new windows are denied (`setWindowOpenHandler`), only `https://` links open in the system browser | `main.ts` |
| Electron | Microphone permission only for our own page and window; every other permission is denied | `main.ts` |
| Electron | IPC answers only our own window (`event.sender` check); the main process writes export files itself | `main.ts`, `preload.ts` |
| Server | Listens on `127.0.0.1` only; `Host` must be `127.0.0.1:<port>` (DNS rebinding); every `/api/v1` call needs the per-start 32-byte token, compared in constant time | `apps/server/src/middleware/auth.ts` |
| Server | JSON bodies ≤ 1 MB, speech uploads ≤ 2 MB and WAV only, all input parsed with Zod (unknown fields rejected) | routes |
| Answers | No endpoint returns answers, accepted alternatives or transcripts before an answer is submitted: `ExerciseView` (sessions, placement) is checked by contract tests; placement feedback is right/wrong only; course JSON files are not served | contract tests, `content-audio.test.ts` |
| AI | The learner's answer is passed to the model as quoted data; the content's expected answer is always shown separately (R4) | `services/explain/prompt.ts` |
| Network | The only outgoing requests are the opt-in model downloads (fixed URLs, SHA-256 verified); explanations make no connection (blocked-socket test) | `services/models`, `explanation.test.ts` |

## Found and fixed

| # | Finding | Fix | Test |
|---|---|---|---|
| S1 | **MongoDB had no password.** It listened on 127.0.0.1 only, but any other user or program on the computer could connect to its port and read or delete learner data. | `mongod --auth`. On first start the server creates a temporary admin through MongoDB's localhost exception, uses it to create its own least-privilege user (`readWrite` + `dbAdmin` on the app database), and removes the admin. The random password is kept in `db-credentials.json` (mode 0600) in the data folder. | `db-auth.test.ts`, `services.test.ts`, all e2e |
| S2 | The page's CSP allowed connections to **any port** on 127.0.0.1 (`connect-src http://127.0.0.1:*`), i.e. to other local services. | `connect-src 'self'`, `media-src 'self' blob:`, plus `object-src 'none'`, `base-uri 'none'`, `form-action 'self'`. | `security.test.ts` |
| S3 | The server sent no security headers. | Every response: CSP (incl. `frame-ancestors 'none'`), `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, COOP/CORP `same-origin`; `/api` responses `Cache-Control: no-store`. | `security.test.ts` |
| S4 | Test-only switches (`LANGAPP_TEST_WINDOW`, `LANGAPP_E2E_SAVE_DIR`, `LANGAPP_FAKE_*`, `LANGAPP_CLOCK_OFFSET_MS`) would also work in an installed app. | Ignored when `app.isPackaged`. | review of `main.ts` |

## Update for 002-course-chapters (2026-12-26)

| Area | Check | Where |
|---|---|---|
| New endpoints | `/courses/:id/chapters`, `/chapters/:id` (and `/parts/:part/opened`, `/sessions`) and `/courses/:id/sources` are under `/api/v1`: same token, `Host` check and headers; ids and part names are checked against a pattern or enum before any query | `routes/chapters.ts`, `routes/sources.ts` |
| Answers | The overview, chapter, sources and opened-part responses, chapter rounds and mixed sessions never contain answers, accepted answers or transcripts; a chapter only gives the number of exercises; a recall exercise does not contain its word | `chapters.contract.test.ts` |
| Lesson text | Structured data, never HTML: markup in any field is shown as plain text, and no code uses `dangerouslySetInnerHTML` | `lesson.test.tsx` |
| Source links | **Found and fixed**: the validator accepted any URL scheme for a source, also `javascript:`. Now only `https://`, which is also all the desktop shell passes on to the system browser | `known-words.test.ts`, `main.ts` |
| Test switches | `LANGAPP_INCLUDE_CONCEPT` and `LANGAPP_CONTENT_DIR` are ignored in an installed app | `main.ts`, `paths.ts` |

A word that a learner recalls can be looked up in the chapter itself, as in any textbook; that is
intended.

## Accepted risks

- **Speaking model audio** is served by URL before answering (it is the spoken answer). The UI only
  plays it in the feedback; a learner who looks up the URL can hear it early. Not a privacy issue.
- **The session token is readable by the page's own scripts** (it must be, to call the API). Only
  our own bundled code runs in the page (`script-src 'self'`, no remote content).
- **Local administrator / same user**: a program running as the learner can read the data folder,
  including the database password. Protecting against the learner's own account is out of scope.
- **Build-tool advisories** (`npm audit`: `tar`, `electron-builder` dependencies) affect packaging
  and building from source, not the running app; revisit when updating the packaging toolchain.

## To do with packaging (T124)

Electron fuses (`runAsNode`, `enableNodeOptionsEnvironmentVariable`, `enableNodeCliInspectArguments`
off; ASAR integrity and `onlyLoadAppFromAsar` on).
