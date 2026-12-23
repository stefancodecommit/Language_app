/** T051 — practice sessions end to end through the API (US1, contracts/local-api.md). */
import { beforeEach, describe, expect, it } from 'vitest';
import { SKILLS, type SessionView } from '@langapp/shared';
import { useTestDb } from '../helpers/db.js';
import { api, testApp } from '../helpers/app.js';
import { seedCourse, setFeatures } from '../helpers/seed.js';
import { createSessionService } from '../../src/services/sessions/index.js';
import { createFakeRecogniser } from '../../src/services/speech/fake.js';
import type { SpeechRecogniser } from '../../src/services/speech/index.js';

useTestDb();

const WAV = Buffer.concat([
  Buffer.from('RIFF'),
  Buffer.alloc(4),
  Buffer.from('WAVE'),
  Buffer.alloc(32000),
]);

function appWith(recogniser: SpeechRecogniser = createFakeRecogniser()) {
  const recordings: string[] = [];
  const sessions = createSessionService({ recogniser });
  return { app: api(testApp({ sessions })), recordings };
}

async function start(app: ReturnType<typeof api>, level = 'A1') {
  const res = await app.post('/courses/nl-es/sessions').send({ level });
  expect(res.status).toBe(200);
  return res.body as SessionView;
}

const answerFor = (s: SessionView, skill: string) => s.exercises.find((e) => e.skill === skill)!;

describe('practice sessions', () => {
  beforeEach(async () => {
    await seedCourse();
    await setFeatures({ speech: 'on' });
  });

  it('starts with 10–20 unique exercises from at least 3 skills; two sessions cover all 4', async () => {
    const { app } = appWith();
    const first = await start(app);
    expect(first.exercises.length).toBeGreaterThanOrEqual(10);
    expect(first.exercises.length).toBeLessThanOrEqual(20);
    const ids = first.exercises.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    const skills1 = new Set(first.exercises.map((e) => e.skill));
    expect(skills1.size).toBeGreaterThanOrEqual(3);

    expect((await app.delete(`/sessions/${first.sessionId}`)).status).toBe(204);
    const second = await start(app);
    expect(second.sessionId).not.toBe(first.sessionId);
    const all = new Set([...skills1, ...second.exercises.map((e) => e.skill)]);
    expect(all).toEqual(new Set(SKILLS));
  });

  it('returns the in-progress session again on start, with attempts and where to resume', async () => {
    const { app } = appWith();
    const s = await start(app);
    const ex = s.exercises[0]!;
    if (ex.type === 'speak') {
      await app
        .post(`/sessions/${s.sessionId}/skip`)
        .send({ exerciseId: ex.id, reason: 'no-microphone' });
    } else {
      await app.post(`/sessions/${s.sessionId}/answers`).send({ exerciseId: ex.id, response: 'x' });
    }
    const again = await start(app, 'A1');
    expect(again.sessionId).toBe(s.sessionId);
    expect(again.resumedAt).toBe(1);
    expect(again.attempts).toHaveLength(1);
    const got = await app.get(`/sessions/${s.sessionId}`);
    expect(got.status).toBe(200);
    expect(got.body.attempts).toHaveLength(1);
  });

  it('gives feedback for correct, almost and incorrect answers', async () => {
    const { app } = appWith();
    const s = await start(app);
    const [w1, w2, w3] = s.exercises.filter((e) => e.skill === 'writing');
    const post = (exerciseId: string, response: string) =>
      app.post(`/sessions/${s.sessionId}/answers`).send({ exerciseId, response });

    const correct = await post(w1!.id, 'la casa es grande');
    expect(correct.status).toBe(200);
    expect(correct.body).toMatchObject({
      result: 'correct',
      points: 10,
      expected: 'La casa es grande.',
      alsoAcceptable: ['La casa es muy grande.'],
    });

    const almost = await post(w2!.id, 'La csa es grande');
    expect(almost.body).toMatchObject({ result: 'almost', points: 5, diff: { category: 'typo' } });

    const wrong = await post(w3!.id, 'El perro es pequeño');
    expect(wrong.body).toMatchObject({ result: 'incorrect', points: 0 });

    // The same exercise cannot be answered twice.
    expect((await post(w1!.id, 'otra vez')).status).toBe(409);
  });

  it('shows the transcript after a listening answer', async () => {
    const { app } = appWith();
    const s = await start(app);
    const l = answerFor(s, 'listening');
    const res = await app
      .post(`/sessions/${s.sessionId}/answers`)
      .send({ exerciseId: l.id, response: 'Me llamo Carlos' });
    expect(res.body).toMatchObject({ result: 'correct', transcript: 'Me llamo Carlos.' });
  });

  it('rejects an exercise that is not in the session and a text answer to a speaking exercise', async () => {
    const { app } = appWith();
    const s = await start(app);
    const bad = await app
      .post(`/sessions/${s.sessionId}/answers`)
      .send({ exerciseId: 'nl-es.A1.w.9999', response: 'x' });
    expect(bad.status).toBe(400);
    const sp = answerFor(s, 'speaking');
    const spoken = await app
      .post(`/sessions/${s.sessionId}/answers`)
      .send({ exerciseId: sp.id, response: 'Buenos días' });
    expect(spoken.status).toBe(400);
  });

  it('scores a spoken answer and shows the recognised text', async () => {
    const { app } = appWith();
    const s = await start(app);
    const sp = answerFor(s, 'speaking');
    const res = await app
      .post(`/sessions/${s.sessionId}/answers/speech`)
      .field('exerciseId', sp.id)
      .attach('audio', WAV, { filename: 'answer.wav', contentType: 'audio/wav' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      result: 'correct',
      points: 10,
      recognisedText: 'Buenos días.',
    });
  });

  it('asks to try again on uncertain speech and scores the 3rd uncertain try as incorrect', async () => {
    const { app } = appWith({ transcribe: async () => ({ text: '', confidence: 0 }) });
    const s = await start(app);
    const sp = answerFor(s, 'speaking');
    const send = () =>
      app
        .post(`/sessions/${s.sessionId}/answers/speech`)
        .field('exerciseId', sp.id)
        .attach('audio', WAV, { filename: 'answer.wav', contentType: 'audio/wav' });
    const r1 = await send();
    expect(r1.status).toBe(422);
    expect(r1.body.error).toMatchObject({ code: 'speech_uncertain', details: { triesLeft: 2 } });
    expect((await send()).body.error.details.triesLeft).toBe(1);
    const r3 = await send();
    expect(r3.status).toBe(200);
    expect(r3.body).toMatchObject({ result: 'incorrect', points: 0 });
  });

  it('rejects uploads that are not WAV or are too large', async () => {
    const { app } = appWith();
    const s = await start(app);
    const sp = answerFor(s, 'speaking');
    const notWav = await app
      .post(`/sessions/${s.sessionId}/answers/speech`)
      .field('exerciseId', sp.id)
      .attach('audio', Buffer.from('not audio at all'), {
        filename: 'a.wav',
        contentType: 'audio/wav',
      });
    expect(notWav.status).toBe(400);
    const big = Buffer.concat([WAV, Buffer.alloc(2 * 1024 * 1024)]);
    const tooBig = await app
      .post(`/sessions/${s.sessionId}/answers/speech`)
      .field('exerciseId', sp.id)
      .attach('audio', big, { filename: 'a.wav', contentType: 'audio/wav' });
    expect(tooBig.status).toBe(400);
  });

  it('refuses spoken answers when speech recognition is not available', async () => {
    await setFeatures({ speech: 'unavailable' });
    const { app } = appWith();
    const s = await start(app);
    const sp = answerFor(s, 'speaking');
    const res = await app
      .post(`/sessions/${s.sessionId}/answers/speech`)
      .field('exerciseId', sp.id)
      .attach('audio', WAV, { filename: 'answer.wav', contentType: 'audio/wav' });
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('feature_unavailable');
  });

  it('leaves skipped exercises out of points possible and completes with overall and per-skill %', async () => {
    await setFeatures({ speech: 'unavailable' });
    const { app } = appWith();
    const s = await start(app);
    for (const ex of s.exercises) {
      const res =
        ex.skill === 'speaking'
          ? await app
              .post(`/sessions/${s.sessionId}/skip`)
              .send({ exerciseId: ex.id, reason: 'speech-unavailable' })
          : ex.skill === 'listening'
            ? await app
                .post(`/sessions/${s.sessionId}/skip`)
                .send({ exerciseId: ex.id, reason: 'no-audio' })
            : await app.post(`/sessions/${s.sessionId}/answers`).send({
                exerciseId: ex.id,
                response: ex.skill === 'reading' ? '20' : 'La casa es grande.',
              });
      expect(res.status).toBe(200);
      if (ex.skill === 'speaking' || ex.skill === 'listening') {
        expect(res.body).toMatchObject({ result: 'skipped', points: 0 });
      }
    }
    const done = await app.post(`/sessions/${s.sessionId}/complete`);
    expect(done.status).toBe(200);
    expect(done.body).toEqual({
      sessionId: s.sessionId,
      score: {
        overall: 100,
        perSkill: { reading: 100, writing: 100, listening: null, speaking: null },
      },
      reviewAccuracy: null,
      levelUpSuggested: false,
    });
    // Completed sessions can no longer be answered or abandoned.
    expect(
      (
        await app
          .post(`/sessions/${s.sessionId}/answers`)
          .send({ exerciseId: s.exercises[0]!.id, response: 'x' })
      ).status,
    ).toBe(409);
    expect((await app.delete(`/sessions/${s.sessionId}`)).status).toBe(409);
    // A new start gives a new session.
    expect((await start(app)).sessionId).not.toBe(s.sessionId);
  });

  it('cannot complete a session with unanswered exercises', async () => {
    const { app } = appWith();
    const s = await start(app);
    expect((await app.post(`/sessions/${s.sessionId}/complete`)).status).toBe(409);
  });

  it('only allows skip reasons that fit the exercise', async () => {
    const { app } = appWith();
    const s = await start(app);
    const w = answerFor(s, 'writing');
    const res = await app
      .post(`/sessions/${s.sessionId}/skip`)
      .send({ exerciseId: w.id, reason: 'no-microphone' });
    expect(res.status).toBe(400);
  });

  it('gives a shorter session without repeats when the level has few exercises', async () => {
    await seedCourse({
      courseId: 'nl-fr',
      levels: { A1: { reading: 2, writing: 2, listening: 1, speaking: 1 } },
    });
    const { app } = appWith();
    const res = await app.post('/courses/nl-fr/sessions').send({ level: 'A1' });
    expect(res.status).toBe(200);
    expect(res.body.exercises).toHaveLength(6);
  });

  it('404s for an unknown course, session or level without content', async () => {
    const { app } = appWith();
    expect((await app.post('/courses/nl-pt/sessions').send({ level: 'A1' })).status).toBe(404);
    expect((await app.post('/courses/nl-es/sessions').send({ level: 'B2' })).status).toBe(400);
    expect((await app.get('/sessions/000000000000000000000000')).status).toBe(404);
    expect((await app.get('/sessions/not-an-id')).status).toBe(404);
  });
});
