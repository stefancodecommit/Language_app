/** T015 — a chapter: lesson, parts opened, chapter rounds, finishing (US1, FR-003–FR-010). */
import { beforeEach, describe, expect, it } from 'vitest';
import type { ChapterView, SessionSummary, SessionView } from '@langapp/shared';
import { useTestDb } from '../helpers/db.js';
import { setFeatures } from '../helpers/seed.js';
import { testClock, wiredApp } from '../helpers/services.js';
import { importChapters, playRound } from '../helpers/chapters.js';
import { ChapterProgress } from '../../src/models/chapter-progress.js';

useTestDb();

const FAMILIE = 'nl-es.A1.familie';

describe('chapters', () => {
  beforeEach(async () => {
    await importChapters();
    await setFeatures({ speech: 'on' });
  });

  it('returns the lesson and the progress, never exercise answers', async () => {
    const { app } = wiredApp(testClock());
    const res = await app.get(`/chapters/${FAMILIE}`);
    expect(res.status).toBe(200);
    const c = res.body as ChapterView;
    expect(c).toMatchObject({
      id: FAMILIE,
      courseId: 'nl-es',
      level: 'A1',
      number: 2,
      title: 'Familie',
      concept: false,
      exerciseCount: 4,
      previousChapterId: 'nl-es.A1.kennismaken',
      nextChapterId: null,
      progress: {
        status: 'not-started',
        partsOpened: { grammar: null, vocabulary: null, text: null },
        bestScore: null,
        sessions: 0,
        finishedAt: null,
      },
    });
    expect(c.lesson.grammar.blocks.length).toBeGreaterThan(0);
    expect(c.lesson.vocabulary[0]).toMatchObject({ term: 'la madre', meaning: 'de moeder' });
    expect(c.lesson.vocabulary[0]).not.toHaveProperty('forms');
    expect(c.lesson.text.lines[0]).toMatchObject({ speaker: 'Ana' });
    const json = JSON.stringify(c);
    for (const secret of ['"answers"', '"acceptAlso"', '"transcript"'])
      expect(json).not.toContain(secret);
  });

  it('404s for an unknown or malformed chapter', async () => {
    const { app } = wiredApp(testClock());
    expect((await app.get('/chapters/nl-es.A1.nope')).status).toBe(404);
    expect((await app.get('/chapters/x')).status).toBe(404);
  });

  it('records opened parts', async () => {
    const { app } = wiredApp(testClock());
    const res = await app.post(`/chapters/${FAMILIE}/parts/grammar/opened`);
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('in-progress');
    expect(res.body.partsOpened.grammar).toBe('2026-12-01T09:00:00.000Z');
    expect((await app.post(`/chapters/${FAMILIE}/parts/exercises/opened`)).status).toBe(400);
  });

  it('starts a chapter round from that chapter, covering all four skills, and resumes it', async () => {
    const { app } = wiredApp(testClock());
    const res = await app.post(`/chapters/${FAMILIE}/sessions`);
    expect(res.status).toBe(200);
    const s = res.body as SessionView;
    expect(s).toMatchObject({ kind: 'chapter', chapterId: FAMILIE, level: 'A1' });
    expect(s.exercises.map((e) => e.id).every((id) => id.startsWith(`${FAMILIE}.`))).toBe(true);
    expect(new Set(s.exercises.map((e) => e.skill)).size).toBe(4);
    const again = (await app.post(`/chapters/${FAMILIE}/sessions`)).body as SessionView;
    expect(again.sessionId).toBe(s.sessionId);
    // A mixed session in the same course does not block, and is not blocked by, the chapter round.
    const mixed = await app.post('/courses/nl-es/sessions').send({ level: 'A1' });
    expect(mixed.status).toBe(200);
    expect(mixed.body.sessionId).not.toBe(s.sessionId);
    expect(mixed.body.kind).toBe('mixed');
  });

  it('finishes the chapter only with all parts opened and a round of at least 70%', async () => {
    const { app } = wiredApp(testClock());
    await app.post(`/chapters/${FAMILIE}/parts/grammar/opened`);
    const low = (await app.post(`/chapters/${FAMILIE}/sessions`)).body as SessionView;
    const lowSummary = (await playRound(app, low, false)) as SessionSummary;
    expect(lowSummary.chapter).toEqual({
      chapterId: FAMILIE,
      bestScore: 0,
      finished: false,
      partsMissing: ['vocabulary', 'text'],
      nextChapterId: null,
    });

    const good = (await app.post(`/chapters/${FAMILIE}/sessions`)).body as SessionView;
    expect(good.sessionId).not.toBe(low.sessionId);
    const goodSummary = (await playRound(app, good, true)) as SessionSummary;
    expect(goodSummary.chapter).toMatchObject({ bestScore: 100, finished: false });

    await app.post(`/chapters/${FAMILIE}/parts/vocabulary/opened`);
    const last = await app.post(`/chapters/${FAMILIE}/parts/text/opened`);
    expect(last.body).toMatchObject({ status: 'finished', bestScore: 100, sessions: 2 });
    expect(last.body.finishedAt).not.toBeNull();
    const stored = await ChapterProgress.findOne({ chapterId: FAMILIE }).lean();
    expect(stored).toMatchObject({ courseId: 'nl-es', status: 'finished', bestScore: 100 });
  });

  it('reports the next chapter when a chapter is finished', async () => {
    const { app } = wiredApp(testClock());
    const KENNIS = 'nl-es.A1.kennismaken';
    for (const part of ['grammar', 'vocabulary', 'text']) {
      await app.post(`/chapters/${KENNIS}/parts/${part}/opened`);
    }
    const s = (await app.post(`/chapters/${KENNIS}/sessions`)).body as SessionView;
    const summary = (await playRound(app, s, true)) as SessionSummary;
    expect(summary.chapter).toEqual({
      chapterId: KENNIS,
      bestScore: 100,
      finished: true,
      partsMissing: [],
      nextChapterId: FAMILIE,
    });
    const next = (await app.get(`/chapters/${FAMILIE}`)).body as ChapterView;
    expect(next.recommendedNext).toBe(true);
    expect(((await app.get(`/chapters/${KENNIS}`)).body as ChapterView).recommendedNext).toBe(
      false,
    );
  });
});
