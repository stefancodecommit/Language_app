/** T100 — review items in sessions with a controllable clock (FR-022, research R7). */
import { beforeEach, describe, expect, it } from 'vitest';
import type { AttemptFeedback, SessionSummary, SessionView } from '@langapp/shared';
import { useTestDb } from '../helpers/db.js';
import { seedCourse, setFeatures } from '../helpers/seed.js';
import { testClock, wiredApp } from '../helpers/services.js';
import { ReviewItem } from '../../src/models/review-item.js';
import { Session } from '../../src/models/session.js';

useTestDb();

const WAV = Buffer.concat([
  Buffer.from('RIFF'),
  Buffer.alloc(4),
  Buffer.from('WAVE'),
  Buffer.alloc(32000),
]);
const RIGHT: Record<string, string> = {
  reading: '20',
  writing: 'La casa es grande.',
  listening: 'Me llamo Carlos.',
};
type App = ReturnType<typeof wiredApp>['app'];

/** Answers every exercise; `wrong` decides per exercise. Speaking is spoken (correct) or skipped. */
async function runSession(app: App, courseId: string, wrong: (skill: string) => boolean) {
  const s = (await app.post(`/courses/${courseId}/sessions`).send({ level: 'A1' }))
    .body as SessionView;
  const feedback: AttemptFeedback[] = [];
  for (const ex of s.exercises) {
    const res =
      ex.skill === 'speaking'
        ? wrong('speaking')
          ? await app
              .post(`/sessions/${s.sessionId}/skip`)
              .send({ exerciseId: ex.id, reason: 'no-microphone' })
          : await app
              .post(`/sessions/${s.sessionId}/answers/speech`)
              .field('exerciseId', ex.id)
              .attach('audio', WAV, { filename: 'a.wav', contentType: 'audio/wav' })
        : await app
            .post(`/sessions/${s.sessionId}/answers`)
            .send({ exerciseId: ex.id, response: wrong(ex.skill) ? 'mal' : RIGHT[ex.skill]! });
    expect(res.status).toBe(200);
    feedback.push(res.body as AttemptFeedback);
  }
  const summary = (await app.post(`/sessions/${s.sessionId}/complete`)).body as SessionSummary;
  return { s, feedback, summary };
}

describe('review items', () => {
  beforeEach(async () => {
    await seedCourse({ levels: { A1: { reading: 6, writing: 6, listening: 6, speaking: 6 } } });
    await setFeatures({ explanations: 'on', speech: 'on' });
  });

  it('turns mistakes into review items, but not correct or skipped answers', async () => {
    const clock = testClock();
    const { app } = wiredApp(clock);
    const { feedback } = await runSession(
      app,
      'nl-es',
      (skill) => skill === 'writing' || skill === 'speaking',
    );
    const wrongIds = feedback.filter((f) => f.result === 'incorrect').map((f) => f.exerciseId);
    expect(wrongIds.length).toBeGreaterThan(0);
    const items = await ReviewItem.find({ courseId: 'nl-es' }).lean();
    expect(items.map((i) => i.itemId).sort()).toEqual([...wrongIds].sort());
    for (const i of items) {
      expect(i.history).toHaveLength(1);
      expect(i.history[0]).toMatchObject({ result: 'incorrect' });
      expect(i.fsrs!.due!.getTime()).toBeGreaterThan(clock.now().getTime());
    }
  });

  it('puts due items in a later session, at most 30%, marked isReview, and stores reviewAccuracy', async () => {
    const clock = testClock();
    const { app } = wiredApp(clock);
    await runSession(app, 'nl-es', () => true); // everything wrong (speaking skipped)
    const mistakes = await ReviewItem.countDocuments({ courseId: 'nl-es' });
    expect(mistakes).toBeGreaterThanOrEqual(4);

    clock.advanceDays(1);
    const { s, summary } = await runSession(app, 'nl-es', () => false);
    const review = s.exercises.filter((e) => e.isReview);
    expect(review.length).toBeGreaterThan(0);
    expect(review.length).toBeLessThanOrEqual(Math.floor(s.exercises.length * 0.3));
    expect(summary.reviewAccuracy).toBe(100);
    const stored = await Session.findById(s.sessionId).lean();
    expect([...stored!.reviewExerciseIds].sort()).toEqual(review.map((e) => e.id).sort());
    expect(stored!.reviewAccuracy).toBe(100);

    // Answered correctly: those items are scheduled again, later than now.
    const reviewed = await ReviewItem.find({
      kind: 'exercise',
      itemId: { $in: review.map((e) => e.id) },
    }).lean();
    for (const r of reviewed) {
      expect(r.history.map((h) => h.result)).toEqual(['incorrect', 'correct']);
      expect(r.fsrs!.due!.getTime()).toBeGreaterThan(clock.now().getTime());
      expect(r.fsrs!.reps).toBe(2);
    }
  });

  it('does not include items that are not due yet', async () => {
    const clock = testClock();
    const { app } = wiredApp(clock);
    await runSession(app, 'nl-es', () => true);
    // No time passes: the first review is due only after a learning step.
    const s = (await app.post('/courses/nl-es/sessions').send({ level: 'A1' })).body as SessionView;
    expect(s.exercises.filter((e) => e.isReview)).toHaveLength(0);
  });

  it('never mixes in review items from another course', async () => {
    await seedCourse({
      courseId: 'nl-fr',
      levels: { A1: { reading: 6, writing: 6, listening: 6, speaking: 6 } },
    });
    const clock = testClock();
    const { app } = wiredApp(clock);
    await runSession(app, 'nl-fr', () => true);
    clock.advanceDays(1);
    const s = (await app.post('/courses/nl-es/sessions').send({ level: 'A1' })).body as SessionView;
    expect(s.exercises.every((e) => e.id.startsWith('nl-es.'))).toBe(true);
    expect(s.exercises.filter((e) => e.isReview)).toHaveLength(0);
  });

  it('marks an item explained when the learner read an explanation for that mistake', async () => {
    const clock = testClock();
    const { app } = wiredApp(clock);
    const s = (await app.post('/courses/nl-es/sessions').send({ level: 'A1' })).body as SessionView;
    const w = s.exercises.find((e) => e.skill === 'writing')!;
    await app.post(`/sessions/${s.sessionId}/answers`).send({ exerciseId: w.id, response: 'mal' });
    expect((await ReviewItem.findOne({ itemId: w.id }).lean())!.explained).toBe(false);
    const res = await app.post(`/sessions/${s.sessionId}/attempts/0/explanation`).buffer(true);
    expect(res.status).toBe(200);
    const item = (await ReviewItem.findOne({ itemId: w.id }).lean())!;
    expect(item.explained).toBe(true);
    expect(item.history.at(-1)).toMatchObject({ result: 'incorrect', explained: true });
  });
});
