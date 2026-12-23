# Language App Constitution

## Core Principles

### I. Local-First & Private

- The app MUST run entirely on the learner's own computer. Core features (lessons, practice,
  progress tracking) MUST work with no internet connection.
- All learner data (progress, vocabulary, settings) MUST be stored locally and MUST NOT be sent to
  any remote server, analytics service, or third party.
- The local backend MUST listen on the loopback interface (`127.0.0.1`/`localhost`) only and MUST
  NOT be reachable from other machines.
- No user accounts, sign-in, telemetry, or tracking. Any future network feature (e.g. optional
  content download) MUST be opt-in, clearly disclosed, and MUST NOT upload learner data.
- Learners MUST be able to export and delete all of their data.

Rationale: language learning data is personal; local-first keeps it private, removes hosting
cost, and keeps the app usable anywhere.

### II. Test-First (NON-NEGOTIABLE)

- Tests MUST be written before the implementation they cover, and MUST be seen to fail before the
  implementation is written (Red → Green → Refactor).
- Every user story in a spec MUST have at least one automated test that proves its acceptance
  criteria.
- Core learning logic (scheduling, scoring, answer checking) MUST have unit tests; API endpoints
  MUST have integration tests against a real local test database.
- A change MUST NOT be committed while any test fails.

Rationale: most code in this project is written by an AI agent; tests written first are the
contract that proves the code does what the spec says.

### III. Learning-Science Driven

- Practice features MUST be grounded in established learning methods: spaced repetition, active
  recall (the learner produces the answer, not only recognises it), and immediate feedback.
- Review scheduling MUST use a documented spaced-repetition algorithm (e.g. SM-2 or FSRS); the
  chosen algorithm and its parameters MUST be stated in the feature plan.
- Each learning feature's spec MUST name the method it applies and how its effect on the learner
  is measured (e.g. recall rate, review accuracy).
- Gamification (points, streaks) MAY be added only when it supports these methods and MUST NOT
  replace them.

Rationale: the app's purpose is durable learning, not time spent in the app.

### IV. Multilingual Content as Data

- Languages, courses, lessons, and vocabulary MUST be defined as data (versioned content files
  imported into the database), never hard-coded in application logic.
- Adding a new target language or course MUST require only new content files, with no code change.
- Content files MUST follow a documented, validated schema; invalid content MUST be rejected at
  import with a clear error.
- All text MUST be stored and handled as UTF-8 and MUST support non-Latin scripts, diacritics, and
  right-to-left languages.
- The app's own interface strings MUST be externalised (i18n) so the UI can be translated.

Rationale: a language app grows by adding content; keeping content out of code lets it grow
without risk to the codebase.

### V. Accessibility

- The UI MUST meet WCAG 2.2 level AA.
- Every feature MUST be fully usable with the keyboard alone, with a visible focus indicator.
- All controls MUST have accessible names and work with screen readers; audio content MUST have a
  text alternative.
- Text MUST remain usable at 200% zoom, and colour MUST NOT be the only way information (e.g.
  right/wrong answer) is conveyed.
- Automated accessibility checks (e.g. axe) MUST run as part of the UI test suite.

Rationale: language learners include people with disabilities; accessibility is cheaper to build
in than to retrofit.

## Technology Stack & Constraints

- Stack: MERN, run locally — MongoDB (local instance), Express, React, Node.js (current LTS).
- Delivery: a desktop application installed and run on the learner's machine. The desktop shell
  (e.g. Electron) and how MongoDB is bundled or started are decided in `/speckit-plan` and MUST
  satisfy Principle I.
- Dependencies MUST be actively maintained and free for personal use; each new runtime
  dependency MUST be justified in the feature plan.
- Prefer the simplest design that meets the spec; added layers, services, or abstractions MUST be
  justified in the plan's complexity section.

## Development Workflow

- Every feature follows the Spec Kit flow: `/speckit-specify` → (`/speckit-clarify`) →
  `/speckit-plan` → `/speckit-tasks` → (`/speckit-analyze`) → `/speckit-implement` →
  `/speckit-converge`.
- No implementation starts before the feature has an approved spec, plan, and task list.
- Each plan MUST include a Constitution Check confirming compliance with Principles I–V; any
  deviation MUST be listed and justified there.
- Work is committed in small, focused commits; every commit MUST pass the full test suite.

## Governance

- This constitution supersedes all other project practices. Where a spec, plan, or task
  conflicts with it, the constitution wins until it is amended.
- Amendments are made with `/speckit-constitution`, MUST state the reason for the change, and
  MUST be approved by the project owner.
- Versioning follows semantic versioning: MAJOR for removing or redefining a principle, MINOR for
  adding a principle or section or materially expanding guidance, PATCH for clarifications and
  wording fixes.
- Compliance is reviewed at every `/speckit-plan` (Constitution Check) and `/speckit-analyze`;
  unjustified violations block implementation.

**Version**: 1.0.0 | **Ratified**: 2026-12-23 | **Last Amended**: 2026-12-23
