/** T075 — placement endpoints against the shared schemas. */
import { beforeEach, describe, expect, it } from 'vitest';
import {
  ErrorEnvelope,
  PlacementAnswerResponse,
  PlacementHistory,
  PlacementResult,
  PlacementView,
} from '@langapp/shared';
import { useTestDb } from '../helpers/db.js';
import { api, testApp } from '../helpers/app.js';
import { seedCourse, setFeatures } from '../helpers/seed.js';
import { createPlacementService } from '../../src/services/placement/index.js';
import { createFakeRecogniser } from '../../src/services/speech/fake.js';

useTestDb();

const ALL = { reading: 3, writing: 3, listening: 3, speaking: 3 };
const WAV = Buffer.concat([
  Buffer.from('RIFF'),
  Buffer.alloc(4),
  Buffer.from('WAVE'),
  Buffer.alloc(32000),
]);
const SECRET_KEYS = ['answers', 'acceptAlso', 'transcript', 'grammarTags', 'placement'];

describe('placement contract', () => {
  beforeEach(async () => {
    await seedCourse({ placement: true, levels: { A1: ALL, A2: ALL, B1: ALL } });
    await setFeatures({ speech: 'on' });
  });

  it('matches the schemas from start to result and history', async () => {
    const app = api(
      testApp({ placement: createPlacementService({ recogniser: createFakeRecogniser() }) }),
    );
    let view = PlacementView.parse((await app.post('/courses/nl-es/placement')).body);
    for (const ex of view.block!.exercises) {
      for (const key of SECRET_KEYS) expect(ex).not.toHaveProperty(key);
    }
    PlacementHistory.parse((await app.get('/courses/nl-es/placement')).body);

    // Everything wrong: A2 then A1, then done.
    for (let guard = 0; guard < 20 && view.status === 'in-progress'; guard++) {
      const ex = view.block!.exercises[view.answeredInBlock]!;
      const res =
        ex.type === 'speak'
          ? await app
              .post(`/placement/${view.testId}/skip`)
              .send({ exerciseId: ex.id, reason: 'no-microphone' })
          : await app
              .post(`/placement/${view.testId}/answers`)
              .send({ exerciseId: ex.id, response: 'mal' });
      expect(res.status).toBe(200);
      const body = PlacementAnswerResponse.parse(res.body);
      view = PlacementView.parse((await app.get(`/placement/${view.testId}`)).body);
      if (body.next.kind === 'completed') expect(view.status).toBe('completed');
    }
    expect(view.result).not.toBeNull();

    const chosen = await app.post(`/placement/${view.testId}/choice`).send({ level: 'A1' });
    PlacementResult.parse(chosen.body);
    const history = PlacementHistory.parse((await app.get('/courses/nl-es/placement')).body);
    expect(history.results).toHaveLength(1);
  });

  it('speech answers and errors use the shared shapes', async () => {
    const app = api(
      testApp({ placement: createPlacementService({ recogniser: createFakeRecogniser() }) }),
    );
    const view = PlacementView.parse((await app.post('/courses/nl-es/placement')).body);
    const sp = view.block!.exercises.find((e) => e.type === 'speak')!;
    const res = await app
      .post(`/placement/${view.testId}/answers/speech`)
      .field('exerciseId', sp.id)
      .attach('audio', WAV, { filename: 'a.wav', contentType: 'audio/wav' });
    PlacementAnswerResponse.parse(res.body);
    const bad = await app.post(`/placement/${view.testId}/choice`).send({ level: 'Z9' });
    expect(bad.status).toBe(400);
    ErrorEnvelope.parse(bad.body);
    const early = await app.post(`/placement/${view.testId}/choice`).send({ level: 'A1' });
    expect(early.status).toBe(409);
    ErrorEnvelope.parse(early.body);
  });
});
