/** T016 — chapter endpoints against the shared schemas. */
import { beforeEach, describe, expect, it } from 'vitest';
import {
  ChapterProgressView,
  CourseOverview,
  ChapterView,
  SessionSummary,
  SessionView,
} from '@langapp/shared';
import { useTestDb } from '../helpers/db.js';
import { setFeatures } from '../helpers/seed.js';
import { testClock, wiredApp } from '../helpers/services.js';
import { importChapters, playRound } from '../helpers/chapters.js';
import { Exercise } from '../../src/models/exercise.js';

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

  it('never shows answers, accepted answers or transcripts before answering (T086)', async () => {
    // Marked, because the lesson may well contain the same sentence as an answer.
    await Exercise.updateMany(
      { type: { $ne: 'multiple-choice' } },
      [{ $set: { answers: ['GEHEIM antwoord'], acceptAlso: ['GEHEIM ook goed'] } }],
      { updatePipeline: true },
    );
    await Exercise.updateMany({}, { $set: { transcript: 'GEHEIM transcript' } });
    const clock = testClock();
    const { app } = wiredApp(clock);
    const secret = (body: unknown) => {
      const text = JSON.stringify(body);
      expect(text).not.toContain('GEHEIM');
      expect(text).not.toMatch(/"(answers|acceptAlso|transcript|expected|forms|withoutArticle)":/);
    };
    const id = 'nl-es.A1.familie';
    secret(CourseOverview.parse((await app.get('/courses/nl-es/chapters')).body));
    const view = ChapterView.parse((await app.get(`/chapters/${id}`)).body);
    secret(view);
    expect(JSON.stringify(view)).not.toContain(`${id}.r.001`); // exercises are only counted
    secret((await app.get('/courses/nl-es/sources')).body);
    secret((await app.post(`/chapters/${id}/parts/vocabulary/opened`)).body);
    const round = SessionView.parse((await app.post(`/chapters/${id}/sessions`)).body);
    secret(round);
    await app.delete(`/sessions/${round.sessionId}`);

    // A word to recall shows the Dutch meaning, never the word itself.
    clock.advanceDays(2);
    const mixed = SessionView.parse(
      (await app.post('/courses/nl-es/sessions').send({ level: 'A1' })).body,
    );
    secret(mixed);
    const recall = mixed.exercises.filter((e) => e.type === 'recall');
    expect(recall.length).toBeGreaterThan(0);
    for (const e of recall) {
      const word = view.lesson.vocabulary.find((v) => v.id === e.id)!;
      expect(JSON.stringify({ ...e, id: '' })).not.toContain(word.term);
    }
  });
});
