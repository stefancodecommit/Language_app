import { describe, it, expect, beforeEach } from 'vitest';
import { CourseSummary, LearnerProfileView, SystemStatus } from '@langapp/shared';
import { LearnerProfile } from '../../src/models/learner-profile.js';
import { useTestDb } from '../helpers/db.js';
import { api, testApp } from '../helpers/app.js';
import { Course } from '../../src/models/course.js';

useTestDb();

const course = (id: string, levels: string[]): Record<string, unknown> => ({
  _id: id,
  name: id === 'nl-es' ? 'Spaans' : 'Frans',
  sourceLang: 'nl',
  targetLang: id.split('-')[1],
  scriptDirection: 'ltr',
  levels,
  contentVersion: '1',
  speechLanguage: id.split('-')[1],
});

describe('courses, profile and system status (contracts/local-api.md)', () => {
  const app = testApp({ getModels: async () => [] });
  const client = api(app);

  beforeEach(async () => {
    await Course.create(course('nl-es', ['A1', 'A2']));
  });

  it('GET /courses lists only courses with installed content', async () => {
    await Course.create(course('nl-fr', []));
    const res = await client.get('/courses');
    expect(res.status).toBe(200);
    const list = res.body.map((c: unknown) => CourseSummary.parse(c));
    expect(list).toEqual([
      { id: 'nl-es', name: 'Spaans', levels: ['A1', 'A2'], scriptDirection: 'ltr' },
    ]);
  });

  it('GET /profile creates the single learner profile on first use', async () => {
    const res = await client.get('/profile');
    expect(res.status).toBe(200);
    const profile = LearnerProfileView.parse(res.body);
    expect(profile).toMatchObject({
      uiLanguage: 'nl',
      activeCourseId: null,
      courses: [],
      keepRecordings: false,
      setupSeen: false,
    });
    const again = await client.get('/profile');
    expect(again.body.createdAt).toBe(profile.createdAt);
  });

  it('PATCH /profile changes activeCourseId and keepRecordings', async () => {
    const res = await client
      .patch('/profile')
      .send({ activeCourseId: 'nl-es', keepRecordings: true });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ activeCourseId: 'nl-es', keepRecordings: true });
  });

  it('PATCH /profile remembers that the setup screen was seen (R12: shown once)', async () => {
    const res = await client.patch('/profile').send({ setupSeen: true });
    expect(res.status).toBe(200);
    expect(res.body.setupSeen).toBe(true);
    expect((await client.get('/profile')).body.setupSeen).toBe(true);
    expect((await client.patch('/profile').send({ setupSeen: false })).status).toBe(400);
  });

  it('PATCH /profile turns an available feature off and on, never an unavailable one', async () => {
    await LearnerProfile.updateOne(
      { _id: 'me' },
      { $set: { 'features.explanations': 'on', 'features.speech': 'unavailable' } },
      { upsert: true },
    );
    const off = await client.patch('/profile').send({ features: { explanations: 'off' } });
    expect(off.status).toBe(200);
    expect(off.body.features).toEqual({ explanations: 'off', speech: 'unavailable' });
    const on = await client.patch('/profile').send({ features: { explanations: 'on' } });
    expect(on.body.features.explanations).toBe('on');
    const blocked = await client.patch('/profile').send({ features: { speech: 'on' } });
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe('conflict');
    expect(
      (await client.patch('/profile').send({ features: { speech: 'unavailable' } })).status,
    ).toBe(400);
  });

  it('PATCH /profile rejects an unknown course and unknown fields', async () => {
    expect((await client.patch('/profile').send({ activeCourseId: 'nl-xx' })).status).toBe(404);
    const res = await client.patch('/profile').send({ uiLanguage: 'en' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('validation_failed');
  });

  it('PUT /profile/courses/:courseId/level starts the course at that level', async () => {
    const res = await client.put('/profile/courses/nl-es/level').send({ level: 'A2' });
    expect(res.status).toBe(200);
    const profile = LearnerProfileView.parse(res.body);
    expect(profile.courses).toEqual([
      { courseId: 'nl-es', currentLevel: 'A2', startedAt: expect.any(String) },
    ]);
    const moved = await client.put('/profile/courses/nl-es/level').send({ level: 'A1' });
    expect(moved.body.courses).toHaveLength(1);
    expect(moved.body.courses[0].currentLevel).toBe('A1');
    expect(moved.body.courses[0].startedAt).toBe(profile.courses[0]!.startedAt);
  });

  it('PUT level rejects a level without content and an unknown course', async () => {
    const res = await client.put('/profile/courses/nl-es/level').send({ level: 'B1' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('validation_failed');
    expect((await client.put('/profile/courses/nl-xx/level').send({ level: 'A1' })).status).toBe(
      404,
    );
    expect((await client.put('/profile/courses/nl-es/level').send({ level: 'Z9' })).status).toBe(
      400,
    );
  });

  it('GET /system/status reports content errors, features and models', async () => {
    const res = await client.get('/system/status');
    expect(res.status).toBe(200);
    const status = SystemStatus.parse(res.body);
    expect(status.contentErrors).toEqual([]);
    expect(status.features).toEqual({
      explanations: expect.any(String),
      speech: expect.any(String),
    });
    expect(status.models).toEqual([]);
  });
});
