/** T050 — every session response matches the shared schemas; answers never leak. */
import { beforeEach, describe, expect, it } from 'vitest';
import { AttemptFeedback, ErrorEnvelope, SessionSummary, SessionView } from '@langapp/shared';
import { useTestDb } from '../helpers/db.js';
import { api, testApp } from '../helpers/app.js';
import { seedCourse, setFeatures } from '../helpers/seed.js';
import { createSessionService } from '../../src/services/sessions/index.js';
import { createFakeRecogniser } from '../../src/services/speech/fake.js';

useTestDb();

const WAV = Buffer.concat([
  Buffer.from('RIFF'),
  Buffer.alloc(4),
  Buffer.from('WAVE'),
  Buffer.alloc(32000),
]);
const SECRET_KEYS = ['answers', 'acceptAlso', 'transcript', 'grammarTags', 'placement'];

describe('session contract', () => {
  beforeEach(async () => {
    await seedCourse();
    await setFeatures({ speech: 'on' });
  });

  it('matches the schemas through a whole session', async () => {
    const app = api(
      testApp({ sessions: createSessionService({ recogniser: createFakeRecogniser() }) }),
    );
    const started = await app.post('/courses/nl-es/sessions').send({ level: 'A1' });
    const view = SessionView.parse(started.body);

    for (const ex of view.exercises) {
      for (const key of SECRET_KEYS) expect(ex).not.toHaveProperty(key);
    }
    expect(JSON.stringify(started.body)).not.toContain('Me llamo Carlos');

    for (const ex of view.exercises) {
      const res =
        ex.type === 'speak'
          ? await app
              .post(`/sessions/${view.sessionId}/answers/speech`)
              .field('exerciseId', ex.id)
              .attach('audio', WAV, { filename: 'a.wav', contentType: 'audio/wav' })
          : await app
              .post(`/sessions/${view.sessionId}/answers`)
              .send({ exerciseId: ex.id, response: 'x' });
      expect(res.status).toBe(200);
      AttemptFeedback.parse(res.body);
    }
    const skip = await app
      .post(`/sessions/${view.sessionId}/skip`)
      .send({ exerciseId: view.exercises[0]!.id, reason: 'no-audio' });
    ErrorEnvelope.parse(skip.body);

    SessionView.parse((await app.get(`/sessions/${view.sessionId}`)).body);
    SessionSummary.parse((await app.post(`/sessions/${view.sessionId}/complete`)).body);
  });

  it('uses the error envelope for validation errors', async () => {
    const app = api(
      testApp({ sessions: createSessionService({ recogniser: createFakeRecogniser() }) }),
    );
    const res = await app.post('/courses/nl-es/sessions').send({ level: 'Z9' });
    expect(res.status).toBe(400);
    expect(ErrorEnvelope.parse(res.body).error.code).toBe('validation_failed');
  });
});
