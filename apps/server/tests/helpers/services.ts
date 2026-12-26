/** Wires the services the way the server does, with a controllable clock and fakes. */
import { createSessionService } from '../../src/services/sessions/index.js';
import { createReviewService } from '../../src/services/review/index.js';
import { createExplanationService } from '../../src/services/explain/index.js';
import { createFakeExplainer } from '../../src/services/explain/fake.js';
import { createFakeRecogniser } from '../../src/services/speech/fake.js';
import { createProgressService } from '../../src/services/progress/index.js';
import { createDataService } from '../../src/services/data/index.js';
import { createChapterService } from '../../src/services/chapters/index.js';
import { api, testApp } from './app.js';

export function testClock(start = '2026-12-01T09:00:00Z') {
  let t = new Date(start).getTime();
  return {
    now: () => new Date(t),
    advanceDays: (n: number) => {
      t += n * 86_400_000;
    },
  };
}

export function wiredApp(opts: { now: () => Date; recordingsDir?: string; tmpDir?: string }) {
  const review = createReviewService({ now: opts.now });
  const sessions = createSessionService({
    recogniser: createFakeRecogniser(),
    review,
    now: opts.now,
  });
  const app = api(
    testApp({
      sessions,
      chapters: createChapterService({ sessions, review, now: opts.now }),
      explanations: createExplanationService({ explainer: () => createFakeExplainer(), review }),
      progress: createProgressService({ now: opts.now }),
      data: createDataService({
        recordingsDir: opts.recordingsDir ?? '/nonexistent-recordings',
        tmpDir: opts.tmpDir ?? '/nonexistent-tmp',
        now: opts.now,
      }),
    }),
  );
  return { app, review };
}
