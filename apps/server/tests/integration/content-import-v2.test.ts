/** T008 — importing content format 2 next to format 1 (002 contracts/content-format.md). */
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useTestDb } from '../helpers/db.js';
import { getImportStatus, importContent } from '../../src/services/content/import.js';
import { Chapter } from '../../src/models/chapter.js';
import { Course } from '../../src/models/course.js';
import { Exercise } from '../../src/models/exercise.js';
import { ReviewItem } from '../../src/models/review-item.js';
import { Session } from '../../src/models/session.js';
import { mongoose } from '../../src/db.js';

useTestDb();

const FIXTURE = join(import.meta.dirname, '../fixtures/content-v2');

describe('content import, format 2', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'langapp-import-v2-'));
    cpSync(FIXTURE, dir, { recursive: true });
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('imports chapters and format-1 levels side by side', async () => {
    const r = await importContent(dir, { includeConcept: true });
    expect(r.courses).toEqual([expect.objectContaining({ courseId: 'nl-es', status: 'imported' })]);
    const course = await Course.findById('nl-es').lean();
    expect(course).toMatchObject({ formatVersion: 2, levels: ['A1', 'B1'], chapterLevels: ['A1'] });
    expect(course!.targets).toBeDefined();
    const chapters = await Chapter.find({ courseId: 'nl-es' }).sort({ number: 1 }).lean();
    expect(chapters.map((c) => c._id)).toEqual(['nl-es.A1.kennismaken', 'nl-es.A1.familie']);
    expect(chapters[1]).toMatchObject({
      level: 'A1',
      number: 2,
      title: 'Familie',
      concept: false,
      review: { status: 'reviewed', reviewer: 'AB' },
    });
    expect(chapters[1]!.lesson!.vocabulary).toHaveLength(3);
    expect(chapters[0]!.concept).toBe(true);
    const ex = await Exercise.findById('nl-es.A1.familie.w.001').lean();
    expect(ex).toMatchObject({ chapterId: 'nl-es.A1.familie', level: 'A1', skill: 'writing' });
    expect((await Exercise.findOne({ level: 'B1' }).lean())!.chapterId).toBeNull();
  });

  it('stores the number words of the manifest, for spoken numbers', async () => {
    const path = join(dir, 'nl-es/manifest.json');
    const manifest = JSON.parse(readFileSync(path, 'utf8'));
    const numberWords = [['cero'], ['uno', 'una', 'un']];
    writeFileSync(path, JSON.stringify({ ...manifest, numberWords }));
    await importContent(dir, { includeConcept: true });
    expect((await Course.findById('nl-es').lean())!.numberWords).toEqual(numberWords);
  });

  it('leaves concept chapters out unless asked (default from LANGAPP_INCLUDE_CONCEPT)', async () => {
    await importContent(dir, { includeConcept: false });
    expect((await Chapter.find().lean()).map((c) => c._id)).toEqual(['nl-es.A1.familie']);
    expect(await Exercise.countDocuments({ chapterId: 'nl-es.A1.kennismaken' })).toBe(0);
    const previous = process.env.LANGAPP_INCLUDE_CONCEPT;
    process.env.LANGAPP_INCLUDE_CONCEPT = '1';
    try {
      await importContent(dir);
      expect(await Chapter.countDocuments()).toBe(2);
    } finally {
      if (previous === undefined) delete process.env.LANGAPP_INCLUDE_CONCEPT;
      else process.env.LANGAPP_INCLUDE_CONCEPT = previous;
    }
  });

  it('re-imports when a chapter file changes, even with the same contentVersion', async () => {
    await importContent(dir, { includeConcept: true });
    const again = await importContent(dir, { includeConcept: true });
    expect(again.courses[0]!.status).toBe('unchanged');
    const file = join(dir, 'nl-es/A1/02-familie.json');
    const c = JSON.parse(readFileSync(file, 'utf8'));
    c.title = 'De familie';
    writeFileSync(file, JSON.stringify(c));
    const changed = await importContent(dir, { includeConcept: true });
    expect(changed.courses[0]!.status).toBe('imported');
    expect((await Chapter.findById('nl-es.A1.familie').lean())!.title).toBe('De familie');
  });

  it('reports a broken chapter, hides only that chapter, and keeps learner data', async () => {
    await Session.create({
      courseId: 'nl-es',
      level: 'A1',
      exerciseIds: ['x'],
      status: 'completed',
    });
    rmSync(join(dir, 'nl-es/audio/A1/familie/text.ogg'));
    const r = await importContent(dir, { includeConcept: true });
    expect(r.courses[0]!.status).toBe('imported');
    expect(getImportStatus().contentErrors).toEqual([
      'nl-es/A1/02-familie.json › lesson.text › audio: file not found',
    ]);
    expect((await Chapter.find().lean()).map((c) => c._id)).toEqual(['nl-es.A1.kennismaken']);
    expect(await Session.countDocuments()).toBe(1);
  });

  it('migrates review items from 001 once to kind and itemId', async () => {
    const coll = mongoose.connection.db!.collection('reviewitems');
    await coll.dropIndexes().catch(() => undefined);
    await coll.createIndex({ courseId: 1, exerciseId: 1 }, { unique: true });
    const fsrs = {
      due: new Date(),
      stability: 1,
      difficulty: 5,
      scheduled_days: 0,
      reps: 1,
      lapses: 0,
      learning_steps: 0,
      state: 1,
      last_review: new Date(),
    };
    await coll.insertMany([
      { courseId: 'nl-es', exerciseId: 'nl-es.B1.w.0001', fsrs, history: [], explained: false },
      { courseId: 'nl-es', exerciseId: 'nl-es.B1.l.0001', fsrs, history: [], explained: true },
    ]);
    await importContent(dir, { includeConcept: true });
    const items = await ReviewItem.find().sort({ itemId: 1 }).lean();
    expect(items.map((i) => [i.kind, i.itemId])).toEqual([
      ['exercise', 'nl-es.B1.l.0001'],
      ['exercise', 'nl-es.B1.w.0001'],
    ]);
    expect(items.every((i) => !('exerciseId' in i))).toBe(true);
    const indexes = (await coll.indexes()).map((i) => i.name);
    expect(indexes).not.toContain('courseId_1_exerciseId_1');
    // Vocabulary items can now be stored next to exercise items.
    await ReviewItem.create({
      courseId: 'nl-es',
      kind: 'vocabulary',
      itemId: 'nl-es.A1.familie.v.001',
      chapterId: 'nl-es.A1.familie',
      fsrs,
    });
    await ReviewItem.create({
      courseId: 'nl-es',
      kind: 'vocabulary',
      itemId: 'nl-es.A1.familie.v.002',
      chapterId: 'nl-es.A1.familie',
      fsrs,
    });
    expect(await ReviewItem.countDocuments()).toBe(4);
  });
});
