import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { cpSync, mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { useTestDb } from '../helpers/db.js';
import { importContent, getImportStatus } from '../../src/services/content/import.js';
import { Course } from '../../src/models/course.js';
import { Exercise } from '../../src/models/exercise.js';

useTestDb();

const FIXTURES = join(import.meta.dirname, '../fixtures/content');

describe('content import (contracts/content-format.md)', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'langapp-content-'));
    cpSync(FIXTURES, dir, { recursive: true });
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const edit = (
    file: string, // eslint-disable-next-line @typescript-eslint/no-explicit-any -- tests poke at arbitrary JSON
    change: (json: any) => void,
  ) => {
    const path = join(dir, file);
    const json = JSON.parse(readFileSync(path, 'utf8'));
    change(json);
    writeFileSync(path, JSON.stringify(json));
  };

  it('imports valid courses with their exercises', async () => {
    const result = await importContent(dir);
    expect(result.courses.map((c) => [c.courseId, c.status]).sort()).toEqual([
      ['nl-es', 'imported'],
      ['nl-fr', 'imported'],
    ]);
    expect(await Course.countDocuments()).toBe(2);
    expect(await Exercise.countDocuments({ courseId: 'nl-es' })).toBe(2);
    const ex = await Exercise.findById('nl-es.A1.w.0001').lean();
    expect(ex?.placement).toBe(true);
    expect(ex?.acceptAlso).toEqual(['Yo soy estudiante.']);
  });

  it('skips a course whose contentVersion did not change', async () => {
    await importContent(dir);
    await Exercise.deleteOne({ _id: 'nl-es.A1.w.0001' }); // would come back on a real re-import
    const result = await importContent(dir);
    expect(result.courses.find((c) => c.courseId === 'nl-es')?.status).toBe('unchanged');
    expect(await Exercise.countDocuments({ courseId: 'nl-es' })).toBe(1);
  });

  it('re-imports a course when its contentVersion changes', async () => {
    await importContent(dir);
    edit('nl-es/manifest.json', (m) => (m.contentVersion = 'test.2'));
    edit('nl-es/A1.json', (f) => f.exercises.pop());
    const result = await importContent(dir);
    expect(result.courses.find((c) => c.courseId === 'nl-es')?.status).toBe('imported');
    expect(await Exercise.countDocuments({ courseId: 'nl-es' })).toBe(1);
    expect((await Course.findById('nl-es').lean())?.contentVersion).toBe('test.2');
  });

  it('rejects the whole course when an audio file is missing, other courses still import', async () => {
    rmSync(join(dir, 'nl-es/audio/A1/nl-es.A1.l.0001.ogg'));
    const result = await importContent(dir);
    const es = result.courses.find((c) => c.courseId === 'nl-es');
    expect(es?.status).toBe('rejected');
    expect(es?.issues.map((i) => i.text)).toContain(
      'nl-es/A1.json › nl-es.A1.l.0001 › prompt.audio: file not found',
    );
    expect(await Course.findById('nl-es')).toBeNull();
    expect(await Exercise.countDocuments({ courseId: 'nl-es' })).toBe(0);
    expect(await Course.findById('nl-fr')).not.toBeNull();
  });

  it('rejects a course with an invalid field and reports it in the import status', async () => {
    edit('nl-es/A1.json', (f) => delete f.exercises[0].answers);
    await importContent(dir);
    const status = getImportStatus();
    expect(
      status.contentErrors.some((e) => e.startsWith('nl-es/A1.json › nl-es.A1.w.0001 › answers')),
    ).toBe(true);
    expect(await Course.findById('nl-es')).toBeNull();
  });

  it('hides a previously imported course once its content becomes invalid', async () => {
    await importContent(dir);
    edit('nl-es/manifest.json', (m) => {
      m.contentVersion = 'test.2';
      m.levels = ['A1', 'A2']; // A2.json does not exist
    });
    const result = await importContent(dir);
    expect(result.courses.find((c) => c.courseId === 'nl-es')?.status).toBe('rejected');
    expect(await Course.findById('nl-es')).toBeNull();
  });

  it('rejects duplicate exercise ids across the course', async () => {
    edit('nl-es/A1.json', (f) => f.exercises.push({ ...f.exercises[0] }));
    const result = await importContent(dir);
    expect(result.courses.find((c) => c.courseId === 'nl-es')?.status).toBe('rejected');
  });

  it('stores content NFC-normalised', async () => {
    edit('nl-fr/A1.json', (f) => (f.exercises[0].answers = ['Je suis étudiant.'.normalize('NFD')]));
    await importContent(dir);
    const ex = await Exercise.findById('nl-fr.A1.w.0001').lean();
    expect(ex?.answers[0]).toBe('Je suis étudiant.'.normalize('NFC'));
  });

  it('reports malformed JSON with the file name', async () => {
    writeFileSync(join(dir, 'nl-fr/A1.json'), '{ not json');
    const result = await importContent(dir);
    const fr = result.courses.find((c) => c.courseId === 'nl-fr');
    expect(fr?.status).toBe('rejected');
    expect(fr?.issues[0]?.text).toMatch(/^nl-fr\/A1\.json › \(file\): invalid JSON/);
  });
});
