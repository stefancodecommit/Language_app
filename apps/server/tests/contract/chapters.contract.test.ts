/** T016 — chapter endpoints against the shared schemas. */
import { beforeEach, describe, expect, it } from 'vitest';
import { ChapterProgressView, ChapterView, SessionSummary, SessionView } from '@langapp/shared';
import { useTestDb } from '../helpers/db.js';
import { setFeatures } from '../helpers/seed.js';
import { testClock, wiredApp } from '../helpers/services.js';
import { importChapters, playRound } from '../helpers/chapters.js';

useTestDb();

describe('chapter contract', () => {
  beforeEach(async () => {
    await importChapters();
    await setFeatures({ speech: 'on' });
  });

  it('matches the schemas', async () => {
    const { app } = wiredApp(testClock());
    const id = 'nl-es.A1.kennismaken';
    const view = ChapterView.parse((await app.get(`/chapters/${id}`)).body);
    expect(view.concept).toBe(true);
    ChapterProgressView.parse((await app.post(`/chapters/${id}/parts/text/opened`)).body);
    const s = SessionView.parse((await app.post(`/chapters/${id}/sessions`)).body);
    const summary = SessionSummary.parse(await playRound(app, s, true));
    expect(summary.chapter).toBeDefined();
  });
});
