/** T039 — chapter words as FSRS review items and recall exercises (002 FR-013–FR-015, C9). */
import { beforeEach, describe, expect, it } from 'vitest';
import { SessionView, type AttemptFeedback } from '@langapp/shared';
import { useTestDb } from '../helpers/db.js';
import { setFeatures } from '../helpers/seed.js';
import { testClock, wiredApp } from '../helpers/services.js';
import { TERMS, importChapters, playRound } from '../helpers/chapters.js';
import { ReviewItem } from '../../src/models/review-item.js';
import { ChapterProgress } from '../../src/models/chapter-progress.js';
import { Session } from '../../src/models/session.js';

useTestDb();

const KENNIS = 'nl-es.A1.kennismaken';
const FAMILIE = 'nl-es.A1.familie';
const DAY = 86_400_000;
type App = ReturnType<typeof wiredApp>['app'];

const openVocabulary = (app: App, id: string) =>
  app.post(`/chapters/${id}/parts/vocabulary/opened`);
async function startMixed(app: App, level = 'A1') {
  const res = await app.post('/courses/nl-es/sessions').send({ level });
  expect(res.status).toBe(200);
  return SessionView.parse(res.body);
}
const abandon = async (app: App, s: SessionView) =>
  expect((await app.delete(`/sessions/${s.sessionId}`)).status).toBeLessThan(300);
const words = (s: SessionView) => s.exercises.filter((e) => e.type === 'recall');
const makeDue = (itemId: string, due: Date) =>
  ReviewItem.updateOne({ itemId }, { $set: { 'fsrs.due': due } });

describe('vocabulary review', () => {
  beforeEach(async () => {
    await importChapters();
    await setFeatures({ speech: 'on', explanations: 'on' });
  });

  it('makes one card per word, first due a day later, and no duplicates', async () => {
    const clock = testClock();
    const { app } = wiredApp(clock);
    await app.post(`/chapters/${KENNIS}/parts/grammar/opened`);
    expect(await ReviewItem.countDocuments()).toBe(0);

    const openedAt = clock.now();
    await Promise.all([openVocabulary(app, KENNIS), openVocabulary(app, KENNIS)]);
    clock.advanceDays(3);
    expect((await openVocabulary(app, KENNIS)).status).toBe(200);
    const items = await ReviewItem.find().lean();
    expect(items.map((i) => i.itemId).sort()).toEqual(
      [...TERMS.keys()].filter((id) => id.startsWith(KENNIS)).sort(),
    );
    for (const i of items) {
      expect(i).toMatchObject({ courseId: 'nl-es', kind: 'vocabulary', chapterId: KENNIS });
      expect(i.fsrs!.due!.getTime()).toBe(openedAt.getTime() + DAY);
      expect(i.history).toHaveLength(0);
    }
  });

  it('shows words only once they are due, as recall exercises, at most 30%', async () => {
    const clock = testClock();
    const { app } = wiredApp(clock);
    await openVocabulary(app, KENNIS);
    const today = await startMixed(app);
    expect(words(today)).toHaveLength(0);
    expect(today.exercises.every((e) => e.id.startsWith(`${KENNIS}.`))).toBe(true);
    await abandon(app, today);

    clock.advanceDays(1);
    const s = await startMixed(app);
    const due = words(s);
    expect(due.length).toBeGreaterThan(0);
    expect(due.every((e) => e.isReview)).toBe(true);
    expect(s.exercises.filter((e) => e.isReview).length).toBeLessThanOrEqual(
      Math.floor(s.exercises.length * 0.3),
    );
    for (const e of due) expect(JSON.stringify(e)).not.toContain(TERMS.get(e.id));
  });

  it('takes the most overdue of words and mistakes, only from opened chapters', async () => {
    const clock = testClock();
    const { app } = wiredApp(clock);
    await openVocabulary(app, KENNIS);
    await openVocabulary(app, FAMILIE);
    const mistake = `${KENNIS}.w.001`;
    const first = await startMixed(app);
    await playRound(app, first, false);
    clock.advanceDays(10);
    const old = (n: number) => new Date(clock.now().getTime() - n * DAY);

    // Both chapters open: 8 exercises, so at most 3 review items: exactly the most overdue ones.
    await makeDue(`${FAMILIE}.v.002`, old(30));
    await makeDue(mistake, old(29));
    await makeDue(`${KENNIS}.v.003`, old(28));
    const s = await startMixed(app);
    const review = s.exercises.filter((e) => e.isReview).map((e) => e.id);
    const order = [`${FAMILIE}.v.002`, mistake, `${KENNIS}.v.003`];
    expect(review.length).toBeGreaterThanOrEqual(2);
    expect([...review].sort()).toEqual(order.slice(0, review.length).sort());
    await abandon(app, s);

    // A chapter the learner has not opened gives neither exercises nor words, however overdue.
    await ChapterProgress.deleteOne({ chapterId: FAMILIE });
    const only = await startMixed(app);
    expect(only.exercises.length).toBeGreaterThan(0);
    expect(only.exercises.every((e) => e.id.startsWith(`${KENNIS}.`))).toBe(true);
  });

  it('keeps chapters skipped by the placement test out of mixed sessions', async () => {
    const { app } = wiredApp(testClock());
    await openVocabulary(app, FAMILIE);
    await ChapterProgress.create({ courseId: 'nl-es', chapterId: KENNIS, status: 'skipped' });
    const s = await startMixed(app);
    expect(s.exercises.every((e) => e.id.startsWith(`${FAMILIE}.`))).toBe(true);
  });

  it('behaves as in 001 without opened chapters and at levels without chapters', async () => {
    const { app } = wiredApp(testClock());
    const all = await startMixed(app);
    expect(new Set(all.exercises.map((e) => e.id.split('.')[2]))).toEqual(
      new Set(['kennismaken', 'familie']),
    );
    await abandon(app, all);
    await openVocabulary(app, KENNIS);
    const b1 = await startMixed(app, 'B1');
    expect(b1.exercises.length).toBeGreaterThan(0);
    expect(b1.exercises.every((e) => e.id.startsWith('nl-es.B1.'))).toBe(true);
  });

  it.each([
    ['right', (t: string) => t, 'correct'],
    ['without its article', (t: string) => t.split(' ')[1]!, 'almost'],
    ['wrong', () => 'mal', 'incorrect'],
  ] as const)('updates the card when a word is answered %s', async (_n, respond, result) => {
    const clock = testClock();
    const { app } = wiredApp(clock);
    await openVocabulary(app, FAMILIE); // all nouns with an article
    clock.advanceDays(1);
    const s = await startMixed(app);
    const word = words(s)[0]!;
    const term = TERMS.get(word.id)!;
    const res = await app
      .post(`/sessions/${s.sessionId}/answers`)
      .send({ exerciseId: word.id, response: respond(term) });
    expect(res.status).toBe(200);
    const fb = res.body as AttemptFeedback;
    expect(fb).toMatchObject({ result, expected: term });
    expect(fb.explanationAvailable).toBe(result !== 'correct');

    const item = (await ReviewItem.findOne({ itemId: word.id }).lean())!;
    expect(item.kind).toBe('vocabulary');
    expect(item.history.map((h) => h.result)).toEqual([result]);
    expect(item.fsrs!.reps).toBe(1);
    expect(item.fsrs!.due!.getTime()).toBeGreaterThan(clock.now().getTime());
    expect(await ReviewItem.countDocuments({ itemId: word.id })).toBe(1);

    // The answered word is still there when the session is opened again.
    const again = SessionView.parse((await app.get(`/sessions/${s.sessionId}`)).body);
    expect(again.attempts[0]).toMatchObject({ exerciseId: word.id, result });
  });

  it('completes a session with words and explains a mistake in one', async () => {
    const clock = testClock();
    const { app } = wiredApp(clock);
    await openVocabulary(app, FAMILIE);
    clock.advanceDays(1);
    const s = await startMixed(app);
    const word = words(s)[0]!;
    await app
      .post(`/sessions/${s.sessionId}/answers`)
      .send({ exerciseId: word.id, response: 'mal' });
    const text = await app.post(`/sessions/${s.sessionId}/attempts/0/explanation`).buffer(true);
    expect(text.status).toBe(200);
    expect((await ReviewItem.findOne({ itemId: word.id }).lean())!.explained).toBe(true);
    const rest = { ...s, exercises: s.exercises.filter((e) => e.id !== word.id) };
    const summary = await playRound(app, rest, true);
    expect(summary.reviewAccuracy).toBe(0);
    expect((await Session.findById(s.sessionId).lean())!.status).toBe('completed');
  });

  it('adds missing cards for vocabulary that was opened before cards existed', async () => {
    const clock = testClock();
    const { app } = wiredApp(clock);
    await openVocabulary(app, KENNIS);
    await ReviewItem.deleteMany({});
    clock.advanceDays(2);
    expect(words(await startMixed(app)).length).toBeGreaterThan(0);
  });
});
