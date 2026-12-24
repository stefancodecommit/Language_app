/** T102 — export and delete all learner data (FR-024). */
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DataExport, type SessionView } from '@langapp/shared';
import { useTestDb } from '../helpers/db.js';
import { seedCourse, setFeatures } from '../helpers/seed.js';
import { testClock, wiredApp } from '../helpers/services.js';
import { Course } from '../../src/models/course.js';
import { Exercise } from '../../src/models/exercise.js';
import { LearnerProfile } from '../../src/models/learner-profile.js';
import { PlacementTest } from '../../src/models/placement-test.js';
import { ReviewItem } from '../../src/models/review-item.js';
import { Session } from '../../src/models/session.js';

useTestDb();

describe('data control', () => {
  let dir: string;
  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), 'langapp-data-'));
    await seedCourse({
      placement: true,
      levels: { A1: { reading: 6, writing: 6, listening: 6, speaking: 6 } },
    });
    await setFeatures({ explanations: 'on' });
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  async function someData(app: ReturnType<typeof wiredApp>['app']) {
    await app.patch('/profile').send({ activeCourseId: 'nl-es', keepRecordings: true });
    const s = (await app.post('/courses/nl-es/sessions').send({ level: 'A1' })).body as SessionView;
    const w = s.exercises.find((e) => e.skill === 'writing')!;
    await app.post(`/sessions/${s.sessionId}/answers`).send({ exerciseId: w.id, response: 'mal' });
    await app.post('/courses/nl-es/placement');
    mkdirSync(join(dir, 'recordings'), { recursive: true });
    writeFileSync(join(dir, 'recordings', 'answer.wav'), 'RIFF');
  }

  it('exports all learner data with a format version, and no course content', async () => {
    const { app } = wiredApp({ ...testClock(), recordingsDir: join(dir, 'recordings') });
    await someData(app);
    const res = await app.get('/data/export');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/^application\/json/);
    expect(res.headers['content-disposition']).toMatch(
      /^attachment; filename="taal-app-gegevens-\d{4}-\d{2}-\d{2}\.json"$/,
    );
    const data = DataExport.parse(res.body);
    expect(data.formatVersion).toBe(1);
    expect(data.profile).toMatchObject({ activeCourseId: 'nl-es', keepRecordings: true });
    expect(data.sessions).toHaveLength(1);
    expect(data.placementTests).toHaveLength(1);
    expect(data.reviewItems).toHaveLength(1);
    const text = JSON.stringify(data);
    expect(text).not.toContain('"exercises"');
    expect(text).not.toContain('contentVersion');
  });

  it('needs the explicit confirmation to delete', async () => {
    const { app } = wiredApp({ ...testClock(), recordingsDir: join(dir, 'recordings') });
    await someData(app);
    for (const body of [{}, { confirm: 'verwijder' }, { confirm: 'ja' }]) {
      const res = await app.delete('/data').send(body);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('validation_failed');
    }
    expect(await Session.countDocuments()).toBe(1);
  });

  it('deletes all learner data and recordings, and keeps course content', async () => {
    const { app } = wiredApp({
      ...testClock(),
      recordingsDir: join(dir, 'recordings'),
      tmpDir: join(dir, 'tmp'),
    });
    await someData(app);
    mkdirSync(join(dir, 'tmp'), { recursive: true });
    writeFileSync(join(dir, 'tmp', 'left-over.wav'), 'RIFF');
    const res = await app.delete('/data').send({ confirm: 'VERWIJDER' });
    expect(res.status).toBe(204);
    expect(await Session.countDocuments()).toBe(0);
    expect(await PlacementTest.countDocuments()).toBe(0);
    expect(await ReviewItem.countDocuments()).toBe(0);
    expect(await LearnerProfile.countDocuments()).toBe(0);
    expect(existsSync(join(dir, 'recordings')) ? readdirSync(join(dir, 'recordings')) : []).toEqual(
      [],
    );
    expect(existsSync(join(dir, 'tmp')) ? readdirSync(join(dir, 'tmp')) : []).toEqual([]);
    expect(await Course.countDocuments()).toBe(1);
    expect(await Exercise.countDocuments()).toBeGreaterThan(0);
    // Afterwards the app starts fresh.
    const profile = await app.get('/profile');
    expect(profile.body).toMatchObject({
      activeCourseId: null,
      courses: [],
      keepRecordings: false,
    });
    expect((await app.get('/courses/nl-es/progress')).body.sessions).toEqual([]);
  });
});
