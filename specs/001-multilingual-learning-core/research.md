# Research: Multilingual Learning Core

**Feature**: [spec.md](./spec.md) | **Plan**: [plan.md](./plan.md) | **Date**: 2026-12-23

Each entry records the decision, why it was chosen, and what else was considered. Versions are
"current stable at implementation time"; the first setup task pins exact versions in
`package-lock.json`.

## R1. Desktop shell

- **Decision**: Electron. The main process starts and supervises the local services (MongoDB, the
  Express server, the speech recogniser) and opens one window that loads the React app.
- **Rationale**: Keeps the whole app in JavaScript/TypeScript as the MERN stack in the constitution
  requires; Electron's bundled Node runtime can run Express and native Node add-ons directly;
  mature packaging (electron-builder) for Linux, Windows and macOS.
- **Alternatives**: Tauri (smaller, but Rust backend — breaks the MERN stack); NW.js (smaller
  ecosystem); plain browser + local server (no installable desktop app, and other local browser
  tabs could reach the server more easily).

## R2. Local backend process and its security

- **Decision**: Express runs in an Electron `utilityProcess`, listening on `127.0.0.1` on a random
  free port. At startup the main process generates a random session token and passes it to both
  the server and the window (via the preload script). Every API request must carry the token in
  an `Authorization` header, and the server rejects requests whose `Host` is not
  `127.0.0.1:<port>`.
- **Same origin (added during implementation)**: the Express server also serves the built UI, and
  the window loads `http://127.0.0.1:<port>/`. UI and API then share one origin, so no CORS rules
  are needed. The Host check covers the UI files too; only `/api/v1` needs the token, because the
  UI files contain no learner data.
- **Rationale**: Constitution I requires loopback-only. The token plus Host check also blocks
  other programs and web pages in the learner's browser (CSRF / DNS-rebinding) from reading or
  changing learner data.
- **Alternatives**: Electron IPC only, no HTTP (not "Express", and harder to test with standard
  HTTP tools); Express in the main process (a crash or a long AI call would freeze the window).

## R3. Database

- **Decision**: MongoDB Community Server, shipped as the unmodified `mongod` binary for each
  target platform inside the installer. Started by the Electron main process with
  `--bind_ip 127.0.0.1`, a random port, and its data directory inside the app's per-user data
  folder. Access through Mongoose.
- **Rationale**: Constitution names MongoDB as a local instance. Shipping `mongod` means the
  learner does not install a database themselves. Mongoose gives schema validation close to the
  data model.
- **Alternatives**: Asking the learner to install MongoDB (bad first-run experience, breaks SC-001);
  an embedded MongoDB-compatible store such as NeDB (not MongoDB, abandoned); SQLite (would break
  the MERN stack in the constitution).
- **Note**: MongoDB Community is SSPL-licensed; redistributing the unmodified binary inside a free,
  personal-use app is permitted. Re-check if the app is ever sold or offered as a service.

- **Access control (added in the security review, T125)**: `mongod` runs with `--auth`. On first
  start the server creates its own least-privilege database user with a random password, kept in
  `db-credentials.json` (mode 0600) in the data folder, so other users and programs on the
  computer cannot read learner data through the database port.

## R4. Local AI for mistake explanations (FR-016–FR-018)

- **Decision**: `node-llama-cpp` running a GGUF model in the server process, CPU by default (GPU
  used automatically when available). Default model: **Qwen3-4B-Instruct (Q4_K_M, ~2.5 GB)**.
  Answers are streamed so text starts appearing within ~2 s; length is capped at ~120 words.
- **Grounding**: The prompt always contains the exercise prompt, the expected and accepted
  answers from the content, the learner's answer, and the mistake category the rule-based
  checker found (R6). The UI always shows the content's expected answer separately, so a wrong
  AI statement can never replace it (spec edge case). The model is told to answer in Dutch.
- **Rationale**: Runs fully offline (FR-017, constitution I); llama.cpp is the most widely used
  CPU inference engine; a 4B model fits in 8 GB machines next to MongoDB and the app; Qwen3 is
  Apache-2.0 licensed and handles Dutch and Spanish.
- **Alternatives**: Gemma 3 4B (comparable quality, more restrictive licence) — kept as the
  comparison model in the evaluation task; 7–8B models (better, but too slow on CPU for SC-003);
  Ollama (needs a separate install by the learner); online APIs (forbidden by FR-017).
- **Validation**: SC-004 is checked with a fixed set of 50 real Spanish mistakes rated by a human;
  the model choice is a config value, so switching model needs no code change.
- **Hardware fallback**: At startup the server checks free memory; below ~5 GB free it disables
  explanations and the UI says so (spec edge case).

## R5. Local speech recognition (FR-010, SC-008)

- **Decision**: `whisper.cpp`, shipped as its command-line binary per platform and called by the
  server. Model: **Whisper `small` multilingual (~470 MB)**, language forced to the course's target
  language (`es`). `base` (~150 MB) is the fallback on weak machines.
- **Audio path**: The renderer records with the browser's MediaRecorder, converts to 16 kHz mono
  WAV, and sends it to the server. The server writes it to a temporary file in the app data
  folder, transcribes it, and deletes the file immediately after scoring unless the learner chose
  to keep recordings (FR-010).
- **Upload parsing**: `multer` parses the multipart upload in memory (WAV only, max 2 MB). It is
  the standard, maintained Express middleware for file uploads; using `busboy` directly was
  rejected as more code for the same result (constitution: runtime dependencies justified).
- **Uncertain recognition**: whisper.cpp returns per-token probabilities; if the average is below
  a threshold (tuned in the SC-008 test) or the text is empty, the app asks the learner to try
  again (max 3 attempts, spec edge case).
- **Rationale**: Whisper is the strongest openly licensed (MIT) multilingual recogniser, works
  offline, and handles Spanish very well; a CLI binary avoids fragile native-module builds.
- **Alternatives**: Vosk (smaller, weaker accuracy); transformers.js Whisper (pure JS but slower on
  CPU); the Web Speech API (sends audio to an online service in Chromium — forbidden).

## R6. Answer checking and scoring (FR-008, FR-009, FR-019)

- **Decision**: A pure, unit-tested function shared by writing and speaking:
  1. Normalise both strings: Unicode NFC, lower-case, trim, collapse spaces, strip punctuation
     (`¿¡.,!?;:"'`).
  2. Exact match with any accepted answer → **correct** (10 points).
  3. Match after removing diacritics, or Damerau-Levenshtein distance 1 for answers ≥ 4 letters →
     **almost correct** (5 points), with the differing characters reported for highlighting.
     The distance rule does not apply to fill-in exercises (writing, `text-answer`): there one letter
     is often the mistake itself ("gusta" for "gustan").
  4. Otherwise **incorrect** (0 points), with a mistake category guessed from the diff
     (missing word, extra word, wrong word, word order, accent), used for review and as AI input.
- Session score = points earned / points possible, overall and per skill, as a whole percentage.
  Skipped exercises (no microphone, no audio) are left out of "points possible".
- For speaking, the recognised text is checked with the same function, but diacritic and
  punctuation differences always count as correct, because speech has none.
- **Rationale**: Deterministic, fast (SC-003 feedback < 2 s), testable; the AI is only used for
  the explanation, never for deciding correctness.

## R7. Spaced repetition (FR-022, constitution III)

- **Decision**: **FSRS** via the `ts-fsrs` library, default parameters, desired retention 0.90.
  A review item is created when an exercise is answered incorrectly or almost correctly; the
  learner's later result is mapped to an FSRS rating (incorrect → Again, almost → Hard,
  correct → Good). Up to 30% of a session's exercises are due review items.
- **Measurement**: The share of due review items answered correctly is stored per session; this is
  the measure for SC-006.
- **Alternatives**: SM-2 (simpler, but FSRS needs fewer reviews for the same retention); Leitner
  boxes (too coarse).

## R8. Placement test (FR-012–FR-015, SC-002)

- **Decision**: An adaptive staircase over CEFR levels, not full item-response theory:
  - Blocks of 6 items at one level, mixing all four skills (at least one of each across two
    blocks).
  - Start at A2. Block score ≥ 75% → move up a level; ≤ 33% → move down; otherwise stay for one
    more block, then stop.
  - Stop when the level is settled (passed level N, failed N+1) or at 8 blocks. There is **no
    time limit** (WCAG 2.2.1, constitution V): the screen shows elapsed time only, and the
    learner can pause and resume at any time.
  - Result = highest level passed with ≥ 60%; all wrong → A1, everything passed → C2 (spec edge
    cases). The per-skill indication is the % correct per skill across all blocks.
  - State is saved after every answer, so the test can be resumed (FR-015).
- **Rationale**: Simple, explainable and testable with fixed answer patterns (US2 independent test);
  at most ~48 items is designed to fit about 25 minutes.
- **Alternatives**: IRT/CAT (needs calibrated item difficulties from many learners — not
  available).

## R9. Content format and pipeline (FR-003, constitution IV)

- **Decision**: Content lives in `content/<course>/` (first course `nl-es`) as UTF-8 JSON files per
  level, plus audio files (Opus in `.ogg`). A Zod schema in `packages/shared` defines the format and
  is also exported as JSON Schema. On startup the server compares each course's
  `manifest.json` version with the database and re-imports changed content; invalid files are
  rejected with a clear error naming file and field.
- **Audio production**: Model audio is produced offline by a content script using **Piper TTS**
  (open, offline Spanish voices) and committed as files; native-speaker recordings can replace
  them later without code changes.
- **Content volume**: Target for the first release: ≥ 200 exercises per level for Spanish
  (1,200 total), at least 20% per skill, enough for ~10 sessions per level without repeats. Writing
  this content (drafted with help, reviewed by a person) is a separate content workstream; the
  app tasks only create a small validated sample per level for development and tests.
- **Rationale**: Adding Portuguese, French, Hungarian or Japanese later means adding a
  `content/nl-pt/` folder — no code change (FR-001, FR-003).

## R10. Frontend

- **Decision**: React with Vite and TypeScript; `react-router` for screens; `react-i18next` with
  Dutch (`nl`) as the only UI language for now; **React Aria Components** for accessible
  building blocks (buttons, radio groups, dialogs, progress bars); `@tanstack/react-query` for
  server state.
- **Rationale**: React Aria implements WCAG keyboard and screen-reader patterns, which lowers the
  risk of failing constitution V; i18next externalises all UI strings (FR-027).
- **Alternatives**: MUI (heavier, its own look); hand-made components (more accessibility bugs).

## R11. Testing

- **Decision**:
  - **Vitest** for unit tests (checker, scoring, FSRS mapping, placement logic, content schema) and
    for server integration tests with **Supertest** against a real `mongod` started by
    **mongodb-memory-server** (constitution II: real local test database).
  - **React Testing Library** + **vitest-axe** for component tests including automated
    accessibility checks.
  - **Playwright** (Electron mode) + **@axe-core/playwright** for end-to-end tests per user story,
    with the AI and speech services replaced by deterministic fakes; separate, slower eval
    scripts cover SC-004 and SC-008 with the real models.
- **Rationale**: One test runner across packages; real database in integration tests.

## R12. Packaging and model download

- **Decision**: electron-builder; first target Linux (AppImage and .deb), then Windows and macOS.
  `mongod` and `whisper-cli` binaries are bundled per platform. The two AI models (~3 GB) are
  **not** in the installer: at first start a setup screen explains what will be downloaded, from
  where, and that no learner data is sent, then downloads them with SHA-256 checks. The learner
  can instead pick already-downloaded model files from disk, fully offline.
- **First run without waiting (FR-028, SC-001)**: the download runs in the background and the
  setup screen can be closed or skipped straight away. Practice works immediately: speaking
  exercises are skipped with reason `speech-unavailable` and explanations report
  `feature_unavailable` until their model is ready. Download progress stays visible in Settings.
- **Rationale**: Keeps the installer small; this is the opt-in, disclosed, upload-free network use
  constitution I allows; after setup everything works offline (SC-009).

## R13. Existing Python scaffold

- **Decision**: Remove `pyproject.toml`, `.python-version` and `src/language_app/`; replace with an
  npm workspaces layout (see plan). Update `.gitignore` for Node.
- **Rationale**: The constitution fixes the stack as MERN; keeping an unused Python package is
  confusing.
