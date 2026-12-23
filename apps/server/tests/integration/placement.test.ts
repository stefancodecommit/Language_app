/** T074 — placement tests through the API (US2; contracts/local-api.md "Placement tests"). */
import { beforeEach, describe, expect, it } from 'vitest';
import {
  levelIndex,
  type Level,
  type PlacementAnswerResponse,
  type PlacementView,
} from '@langapp/shared';
import { useTestDb } from '../helpers/db.js';
import { api, testApp } from '../helpers/app.js';
import { seedCourse, setFeatures } from '../helpers/seed.js';
import { createPlacementService } from '../../src/services/placement/index.js';
import { createFakeRecogniser } from '../../src/services/speech/fake.js';

useTestDb();

const WAV = Buffer.concat([
  Buffer.from('RIFF'),
  Buffer.alloc(4),
  Buffer.from('WAVE'),
  Buffer.alloc(32000),
]);
const SHORT_WAV = WAV.subarray(0, 100);
const ALL = { reading: 3, writing: 3, listening: 3, speaking: 3 };
const RIGHT: Record<string, string> = {
  reading: '20',
  writing: 'La casa es grande.',
  listening: 'Me llamo Carlos.',
};

/** A fresh app instance on the same database, as after an app restart. */
const newApp = () =>
  api(testApp({ placement: createPlacementService({ recogniser: createFakeRecogniser() }) }));
type App = ReturnType<typeof newApp>;

async function answer(app: App, view: PlacementView, exId: string, ok: boolean) {
  const ex = view.block!.exercises.find((e) => e.id === exId)!;
  if (ex.type === 'speak') {
    // A good recording is recognised as the answer; a very short one three times counts as wrong.
    for (let i = 0; i < 3; i++) {
      const res = await app
        .post(`/placement/${view.testId}/answers/speech`)
        .field('exerciseId', ex.id)
        .field('activeMs', '1000')
        .attach('audio', ok ? WAV : SHORT_WAV, { filename: 'a.wav', contentType: 'audio/wav' });
      if (res.status === 200) return res.body as PlacementAnswerResponse;
      expect(res.status).toBe(422);
    }
    throw new Error('speech not scored');
  }
  const res = await app
    .post(`/placement/${view.testId}/answers`)
    .send({ exerciseId: ex.id, response: ok ? RIGHT[ex.skill]! : 'ni idea', activeMs: 1000 });
  expect(res.status).toBe(200);
  return res.body as PlacementAnswerResponse;
}

/** Answers right up to `knows`, wrong above; returns the final response and levels visited. */
async function takeTest(app: App, knows: Level | null) {
  let view = (await app.post('/courses/nl-es/placement')).body as PlacementView;
  const levels: Level[] = [];
  for (let guard = 0; guard < 60; guard++) {
    const block = view.block!;
    if (!levels.length || view.answeredInBlock === 0) levels.push(block.level);
    const ok = knows !== null && levelIndex(block.level) <= levelIndex(knows);
    const ex = block.exercises[view.answeredInBlock]!;
    const res = await answer(app, view, ex.id, ok);
    if (res.next.kind === 'completed') return { result: res.next.result, levels, view };
    view =
      res.next.kind === 'block'
        ? { ...view, block: res.next.block, answeredInBlock: 0 }
        : { ...view, answeredInBlock: view.answeredInBlock + 1 };
  }
  throw new Error('placement did not finish');
}

describe('placement tests', () => {
  beforeEach(async () => {
    await seedCourse({
      placement: true,
      levels: { A1: ALL, A2: ALL, B1: ALL, B2: ALL, C1: ALL, C2: ALL },
    });
    await setFeatures({ speech: 'on' });
  });

  it('starts at A2 with a block of 6 items covering all four skills', async () => {
    const res = await newApp().post('/courses/nl-es/placement');
    expect(res.status).toBe(200);
    const view = res.body as PlacementView;
    expect(view).toMatchObject({
      status: 'in-progress',
      answeredInBlock: 0,
      resumed: false,
      maxBlocks: 8,
      elapsedMs: 0,
      result: null,
    });
    expect(view.block).toMatchObject({ number: 1, level: 'A2' });
    expect(view.block!.exercises).toHaveLength(6);
    expect(new Set(view.block!.exercises.map((e) => e.skill)).size).toBe(4);
  });

  it('gives only right or wrong as feedback', async () => {
    const app = newApp();
    const view = (await app.post('/courses/nl-es/placement')).body as PlacementView;
    const ex = view.block!.exercises.find((e) => e.skill === 'writing')!;
    const res = await app
      .post(`/placement/${view.testId}/answers`)
      .send({ exerciseId: ex.id, response: 'La casa es grande.' });
    expect(res.body).toEqual({ feedback: { result: 'correct' }, next: { kind: 'same-block' } });
    expect(JSON.stringify(res.body)).not.toContain('expected');
  });

  it('accepts spoken answers via multipart', async () => {
    const app = newApp();
    const view = (await app.post('/courses/nl-es/placement')).body as PlacementView;
    const ex = view.block!.exercises.find((e) => e.skill === 'speaking')!;
    const res = await app
      .post(`/placement/${view.testId}/answers/speech`)
      .field('exerciseId', ex.id)
      .attach('audio', WAV, { filename: 'a.wav', contentType: 'audio/wav' });
    expect(res.status).toBe(200);
    expect(res.body.feedback).toEqual({ result: 'correct' });
  });

  it('resumes after a restart at the same item, with elapsed time kept', async () => {
    const first = newApp();
    const view = (await first.post('/courses/nl-es/placement')).body as PlacementView;
    await answer(first, view, view.block!.exercises[0]!.id, true);
    // Right answers: one request each, so exactly 2 × 1000 ms of active time.
    await answer(first, view, view.block!.exercises[1]!.id, true);

    const again = (await newApp().post('/courses/nl-es/placement')).body as PlacementView;
    expect(again.testId).toBe(view.testId);
    expect(again.resumed).toBe(true);
    expect(again.answeredInBlock).toBe(2);
    expect(again.block!.exercises.map((e) => e.id)).toEqual(view.block!.exercises.map((e) => e.id));
    expect(again.elapsedMs).toBe(2000);
    const got = (await newApp().get(`/placement/${view.testId}`)).body as PlacementView;
    expect(got.answeredInBlock).toBe(2);
  });

  it('recommends B1 for answers right up to B1, and accepting sets the course level', async () => {
    const app = newApp();
    const { result, levels } = await takeTest(app, 'B1');
    expect(levels).toEqual(['A2', 'B1', 'B2']);
    expect(result).toMatchObject({ recommendedLevel: 'B1', chosenLevel: null });
    expect(result.perSkill.reading).toBeGreaterThan(0);

    const chosen = await app.post(`/placement/${result.testId}/choice`).send({ level: 'B1' });
    expect(chosen.status).toBe(200);
    expect(chosen.body.chosenLevel).toBe('B1');
    const profile = await app.get('/profile');
    expect(profile.body.activeCourseId).toBe('nl-es');
    expect(profile.body.courses).toEqual([
      expect.objectContaining({ courseId: 'nl-es', currentLevel: 'B1' }),
    ]);
  });

  it('lets the learner choose another level than recommended', async () => {
    const app = newApp();
    const { result } = await takeTest(app, null);
    expect(result.recommendedLevel).toBe('A1');
    await app.post(`/placement/${result.testId}/choice`).send({ level: 'A2' });
    expect((await app.get('/profile')).body.courses[0].currentLevel).toBe('A2');
  });

  it('keeps earlier results when the test is retaken', async () => {
    const app = newApp();
    const one = await takeTest(app, 'A2');
    const two = await takeTest(app, 'C2');
    expect(two.result.recommendedLevel).toBe('C2');
    const history = await app.get('/courses/nl-es/placement');
    expect(history.status).toBe(200);
    expect(history.body.inProgress).toBeNull();
    expect(history.body.results.map((r: { testId: string }) => r.testId)).toEqual([
      two.result.testId,
      one.result.testId,
    ]);
    expect(history.body.results[1].recommendedLevel).toBe('A2');
  });

  it('can be abandoned and restarted', async () => {
    const app = newApp();
    const view = (await app.post('/courses/nl-es/placement')).body as PlacementView;
    const history = (await app.get('/courses/nl-es/placement')).body;
    expect(history.inProgress).toEqual({ testId: view.testId, blockNumber: 1, answeredInBlock: 0 });
    expect((await app.delete(`/placement/${view.testId}`)).status).toBe(204);
    const fresh = (await app.post('/courses/nl-es/placement')).body as PlacementView;
    expect(fresh.testId).not.toBe(view.testId);
    expect(fresh.resumed).toBe(false);
    expect(
      (await app.post(`/placement/${view.testId}/answers`).send({ exerciseId: 'x', response: 'y' }))
        .status,
    ).toBe(409);
  });

  it('lets speaking items be skipped without counting', async () => {
    const app = newApp();
    const view = (await app.post('/courses/nl-es/placement')).body as PlacementView;
    const sp = view.block!.exercises.find((e) => e.skill === 'speaking')!;
    const res = await app
      .post(`/placement/${view.testId}/skip`)
      .send({ exerciseId: sp.id, reason: 'no-microphone' });
    expect(res.status).toBe(200);
    expect(res.body.feedback).toEqual({ result: 'skipped' });
  });

  it('rejects items outside the current block, double answers and unknown tests', async () => {
    const app = newApp();
    const view = (await app.post('/courses/nl-es/placement')).body as PlacementView;
    const ex = view.block!.exercises.find((e) => e.skill === 'reading')!;
    expect(
      (
        await app
          .post(`/placement/${view.testId}/answers`)
          .send({ exerciseId: 'nl-es.C2.r.0001', response: '20' })
      ).status,
    ).toBe(400);
    await app.post(`/placement/${view.testId}/answers`).send({ exerciseId: ex.id, response: '20' });
    expect(
      (
        await app
          .post(`/placement/${view.testId}/answers`)
          .send({ exerciseId: ex.id, response: '20' })
      ).status,
    ).toBe(409);
    expect((await app.get('/placement/000000000000000000000000')).status).toBe(404);
    expect((await app.post('/courses/nl-pt/placement')).status).toBe(404);
  });
});
