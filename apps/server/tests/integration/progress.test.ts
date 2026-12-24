/** T101 — progress overview and session history (FR-020, FR-021, SC-005, SC-010). */
import { beforeEach, describe, expect, it } from 'vitest';
import { CourseProgress, SessionHistoryItem, type SessionView } from '@langapp/shared';
import { z } from 'zod';
import { useTestDb } from '../helpers/db.js';
import { seedCourse, setFeatures } from '../helpers/seed.js';
import { testClock, wiredApp } from '../helpers/services.js';
import { connectDb, disconnectDb } from '../../src/db.js';

const db = useTestDb();

const RIGHT: Record<string, string> = {
  reading: '20',
  writing: 'La casa es grande.',
  listening: 'Me llamo Carlos.',
};
type App = ReturnType<typeof wiredApp>['app'];

/** A session where `wrong(skill, i)` decides; speaking is always skipped. */
async function session(app: App, courseId: string, wrong: (skill: string, i: number) => boolean) {
  const s = (await app.post(`/courses/${courseId}/sessions`).send({ level: 'A1' }))
    .body as SessionView;
  let i = 0;
  for (const ex of s.exercises) {
    if (ex.skill === 'speaking') {
      await app
        .post(`/sessions/${s.sessionId}/skip`)
        .send({ exerciseId: ex.id, reason: 'no-microphone' });
    } else {
      await app
        .post(`/sessions/${s.sessionId}/answers`)
        .send({ exerciseId: ex.id, response: wrong(ex.skill, i++) ? 'mal' : RIGHT[ex.skill]! });
    }
  }
  await app.post(`/sessions/${s.sessionId}/complete`);
  return s;
}

describe('progress', () => {
  beforeEach(async () => {
    await seedCourse({ levels: { A1: { reading: 6, writing: 6, listening: 6, speaking: 6 } } });
    await seedCourse({
      courseId: 'nl-fr',
      levels: { A1: { reading: 6, writing: 6, listening: 6, speaking: 6 } },
    });
    await setFeatures({ explanations: 'on' });
  });

  it('summarises a course: trend, per skill, weak tags, reviews', async () => {
    const clock = testClock();
    const { app } = wiredApp(clock);
    await app.put('/profile/courses/nl-es/level').send({ level: 'A1' });
    await session(app, 'nl-es', (skill) => skill === 'writing'); // writing wrong
    clock.advanceDays(1);
    await session(app, 'nl-es', () => false);
    clock.advanceDays(1);
    await session(app, 'nl-es', () => false);

    const res = await app.get('/courses/nl-es/progress');
    expect(res.status).toBe(200);
    const p = CourseProgress.parse(res.body);
    expect(p.currentLevel).toBe('A1');
    expect(p.sessions).toHaveLength(3);
    expect(p.sessions.map((s) => s.overall)[0]).toBeLessThan(100);
    expect(p.sessions[2]!.overall).toBe(100);
    expect(new Date(p.sessions[0]!.completedAt) < new Date(p.sessions[2]!.completedAt)).toBe(true);
    expect(p.perSkill.speaking).toBeNull();
    expect(p.perSkill.reading).toBe(100);
    expect(p.perSkill.writing).toBeLessThan(100);
    expect(p.weakTags[0]).toMatchObject({ tag: 'ser' });
    expect(p.weakTags.every((t) => t.errorRate > 0)).toBe(true);
    expect(p.reviewItems).toBeGreaterThan(0);
  });

  it('keeps courses separate', async () => {
    const clock = testClock();
    const { app } = wiredApp(clock);
    await session(app, 'nl-fr', () => true);
    const es = CourseProgress.parse((await app.get('/courses/nl-es/progress')).body);
    expect(es.sessions).toEqual([]);
    expect(es.reviewItems).toBe(0);
    expect(es.currentLevel).toBeNull();
    const fr = CourseProgress.parse((await app.get('/courses/nl-fr/progress')).body);
    expect(fr.sessions).toHaveLength(1);
    expect((await app.get('/courses/nl-pt/progress')).status).toBe(404);
  });

  it('pages the session history, newest first', async () => {
    const clock = testClock();
    const { app } = wiredApp(clock);
    for (let i = 0; i < 3; i++) {
      await session(app, 'nl-es', () => false);
      clock.advanceDays(1);
    }
    const page1 = z
      .array(SessionHistoryItem)
      .parse((await app.get('/courses/nl-es/sessions?limit=2')).body);
    expect(page1).toHaveLength(2);
    expect(new Date(page1[0]!.completedAt) > new Date(page1[1]!.completedAt)).toBe(true);
    const page2 = z
      .array(SessionHistoryItem)
      .parse(
        (
          await app.get(
            `/courses/nl-es/sessions?limit=2&before=${encodeURIComponent(page1[1]!.completedAt)}`,
          )
        ).body,
      );
    expect(page2).toHaveLength(1);
    expect(page2[0]).toMatchObject({ level: 'A1', score: { overall: 100 } });
    expect((await app.get('/courses/nl-es/sessions?limit=0')).status).toBe(400);
  });

  it('measures how often explained mistakes are right at their first review (SC-010)', async () => {
    const clock = testClock();
    const { app } = wiredApp(clock);
    // Two writing mistakes, one explained.
    const s = (await app.post('/courses/nl-es/sessions').send({ level: 'A1' })).body as SessionView;
    const writing = s.exercises.filter((e) => e.skill === 'writing');
    let index = 0;
    for (const ex of s.exercises) {
      if (ex.skill === 'speaking') {
        await app
          .post(`/sessions/${s.sessionId}/skip`)
          .send({ exerciseId: ex.id, reason: 'no-microphone' });
      } else {
        const wrongOne = ex.id === writing[0]!.id || ex.id === writing[1]!.id;
        await app
          .post(`/sessions/${s.sessionId}/answers`)
          .send({ exerciseId: ex.id, response: wrongOne ? 'mal' : RIGHT[ex.skill]! });
        if (ex.id === writing[0]!.id) {
          await app.post(`/sessions/${s.sessionId}/attempts/${index}/explanation`).buffer(true);
        }
      }
      index++;
    }
    await app.post(`/sessions/${s.sessionId}/complete`);
    expect(
      CourseProgress.parse((await app.get('/courses/nl-es/progress')).body).explainedReviewAccuracy,
    ).toBeNull();

    clock.advanceDays(1);
    await session(app, 'nl-es', () => false); // both come back as reviews and are answered right
    const p = CourseProgress.parse((await app.get('/courses/nl-es/progress')).body);
    expect(p.explainedReviewAccuracy).toBe(100);
    expect(p.reviewAccuracy).toBe(100);
  });

  it('still shows everything after a server restart (SC-005)', async () => {
    const clock = testClock();
    const first = wiredApp(clock);
    await session(first.app, 'nl-es', () => false);
    await disconnectDb();
    await connectDb(db.uri());
    const again = wiredApp(clock);
    const p = CourseProgress.parse((await again.app.get('/courses/nl-es/progress')).body);
    expect(p.sessions).toHaveLength(1);
    expect((await again.app.get('/courses/nl-es/sessions')).body).toHaveLength(1);
  });
});
