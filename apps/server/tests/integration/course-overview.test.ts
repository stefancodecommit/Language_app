/** T028 — the course overview (FR-008, FR-009), persistence (FR-012) and chapter level-up (FR-011). */
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { CourseOverview, DataExport, type SessionSummary, type SessionView } from '@langapp/shared';
import { useTestDb } from '../helpers/db.js';
import { setFeatures } from '../helpers/seed.js';
import { testClock, wiredApp } from '../helpers/services.js';
import { FIXTURE_V2, importChapters, playRound } from '../helpers/chapters.js';
import { importContent } from '../../src/services/content/import.js';
import { connectDb, disconnectDb } from '../../src/db.js';
import { ChapterProgress } from '../../src/models/chapter-progress.js';

const db = useTestDb();
const KENNIS = 'nl-es.A1.kennismaken';
const FAMILIE = 'nl-es.A1.familie';

async function finish(app: ReturnType<typeof wiredApp>['app'], id: string) {
  for (const part of ['grammar', 'vocabulary', 'text'])
    await app.post(`/chapters/${id}/parts/${part}/opened`);
  const s = (await app.post(`/chapters/${id}/sessions`)).body as SessionView;
  return (await playRound(app, s, true)) as SessionSummary;
}

describe('course overview', () => {
  beforeEach(async () => {
    await importChapters();
    await setFeatures({ speech: 'on' });
  });

  it('lists every level with its chapters, statuses, finished counts and the next step', async () => {
    const { app } = wiredApp(testClock());
    await app.post(`/chapters/${FAMILIE}/parts/grammar/opened`);
    const res = await app.get('/courses/nl-es/chapters');
    expect(res.status).toBe(200);
    const o = CourseOverview.parse(res.body);
    expect(o.levels.map((l) => [l.level, l.available])).toEqual([
      ['A1', true],
      ['A2', false],
      ['B1', false],
      ['B2', false],
      ['C1', false],
      ['C2', false],
    ]);
    expect(o.levels[0]!.chapters).toEqual([
      {
        id: KENNIS,
        number: 1,
        title: 'Kennismaken',
        goal: expect.any(String),
        status: 'not-started',
        bestScore: null,
        concept: true,
        aiChecked: false,
      },
      {
        id: FAMILIE,
        number: 2,
        title: 'Familie',
        goal: expect.any(String),
        status: 'in-progress',
        bestScore: null,
        concept: false,
        aiChecked: false,
      },
    ]);
    expect(o.levels[0]!.finished).toBe(0);
    expect(o.nextChapterId).toBe(KENNIS);

    await finish(app, KENNIS);
    const after = CourseOverview.parse((await app.get('/courses/nl-es/chapters')).body);
    expect(after.levels[0]!.finished).toBe(1);
    expect(after.levels[0]!.chapters[0]).toMatchObject({ status: 'finished', bestScore: 100 });
    expect(after.nextChapterId).toBe(FAMILIE);
    expect((await app.get('/courses/nl-pt/chapters')).status).toBe(404);
  });

  it('suggests the next level when the last chapter of the current level is finished', async () => {
    // A copy of the fixture with an A2 level (format 1), so there is a next level to suggest.
    const dir = mkdtempSync(join(tmpdir(), 'langapp-levelup-'));
    try {
      cpSync(FIXTURE_V2, dir, { recursive: true });
      const b1 = JSON.parse(readFileSync(join(dir, 'nl-es/B1.json'), 'utf8'));
      b1.level = 'A2';
      for (const e of b1.exercises) {
        e.id = e.id.replace('.B1.', '.A2.');
        if (e.prompt.audio) e.prompt.audio = e.prompt.audio.replace('B1', 'A2');
      }
      writeFileSync(join(dir, 'nl-es/A2.json'), JSON.stringify(b1));
      cpSync(join(dir, 'nl-es/audio/B1'), join(dir, 'nl-es/audio/A2'), { recursive: true });
      const audioFiles = JSON.stringify(b1).match(/audio\/A2\/[^"]+/g) ?? [];
      for (const f of audioFiles) {
        cpSync(
          join(dir, 'nl-es', f.replace('/A2/', '/B1/').replace('.A2.', '.B1.')),
          join(dir, 'nl-es', f),
        );
      }
      const m = JSON.parse(readFileSync(join(dir, 'nl-es/manifest.json'), 'utf8'));
      m.levels = ['A1', 'A2', 'B1'];
      writeFileSync(join(dir, 'nl-es/manifest.json'), JSON.stringify(m));
      await importContent(dir, { includeConcept: true });

      const { app } = wiredApp(testClock());
      await app.put('/profile/courses/nl-es/level').send({ level: 'A1' });
      const first = await finish(app, KENNIS);
      expect(first.levelUpSuggested).toBe(false);
      const last = await finish(app, FAMILIE);
      expect(last.levelUpSuggested).toBe(true);
      expect(last.nextLevel).toBe('A2');
      const overview = CourseOverview.parse((await app.get('/courses/nl-es/chapters')).body);
      expect(overview.nextChapterId).toBeNull();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('keeps progress after a restart and a re-import with renumbered chapters', async () => {
    const { app } = wiredApp(testClock());
    await finish(app, FAMILIE);
    await disconnectDb();
    await connectDb(db.uri());
    const dir = mkdtempSync(join(tmpdir(), 'langapp-renumber-'));
    try {
      cpSync(FIXTURE_V2, dir, { recursive: true });
      const swap = (file: string, number: number) => {
        const path = join(dir, 'nl-es/A1', file);
        const c = JSON.parse(readFileSync(path, 'utf8'));
        c.number = number;
        writeFileSync(path, JSON.stringify(c));
      };
      swap('01-kennismaken.json', 2);
      swap('02-familie.json', 1);
      await importContent(dir, { includeConcept: true });
      const again = wiredApp(testClock());
      const o = CourseOverview.parse((await again.app.get('/courses/nl-es/chapters')).body);
      expect(o.levels[0]!.chapters.map((c) => [c.id, c.status])).toEqual([
        [FAMILIE, 'finished'],
        [KENNIS, 'not-started'],
      ]);
      expect(o.nextChapterId).toBe(KENNIS);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('exports chapter progress and deletes it with all data', async () => {
    const { app } = wiredApp(testClock());
    await app.post(`/chapters/${FAMILIE}/parts/text/opened`);
    const data = DataExport.parse((await app.get('/data/export')).body);
    expect(data.chapterProgress).toEqual([
      expect.objectContaining({ chapterId: FAMILIE, status: 'in-progress' }),
    ]);
    expect((await app.delete('/data').send({ confirm: 'VERWIJDER' })).status).toBe(204);
    expect(await ChapterProgress.countDocuments()).toBe(0);
  });
});
