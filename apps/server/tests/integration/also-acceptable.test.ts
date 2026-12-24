/** T088 — a valid alternative answer is accepted and shown as "also acceptable" (US3 scenario 2). */
import { beforeEach, describe, expect, it } from 'vitest';
import type { SessionView } from '@langapp/shared';
import { useTestDb } from '../helpers/db.js';
import { api, testApp } from '../helpers/app.js';
import { seedCourse, setFeatures } from '../helpers/seed.js';
import { createSessionService } from '../../src/services/sessions/index.js';
import { createFakeRecogniser } from '../../src/services/speech/fake.js';

useTestDb();

describe('also-acceptable answers', () => {
  beforeEach(async () => {
    await seedCourse();
    await setFeatures({ explanations: 'on' });
  });

  it('scores an answer from acceptAlso as correct and lists the alternatives', async () => {
    const app = api(
      testApp({ sessions: createSessionService({ recogniser: createFakeRecogniser() }) }),
    );
    const s = (await app.post('/courses/nl-es/sessions').send({ level: 'A1' })).body as SessionView;
    const w = s.exercises.find((e) => e.skill === 'writing')!;
    const res = await app
      .post(`/sessions/${s.sessionId}/answers`)
      .send({ exerciseId: w.id, response: 'la casa es muy grande' });
    expect(res.body).toMatchObject({
      result: 'correct',
      points: 10,
      expected: 'La casa es grande.',
      alsoAcceptable: ['La casa es muy grande.'],
      explanationAvailable: false,
    });
  });
});
