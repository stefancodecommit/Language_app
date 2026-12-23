import { describe, it, expect } from 'vitest';
import { useTestDb } from '../helpers/db.js';
import { Course } from '../../src/models/course.js';
import { Exercise } from '../../src/models/exercise.js';

useTestDb();

const course: Record<string, unknown> = {
  _id: 'nl-es',
  name: 'Spaans',
  sourceLang: 'nl',
  targetLang: 'es',
  scriptDirection: 'ltr',
  levels: ['A1', 'A2'],
  contentVersion: '2026.12.0',
  speechLanguage: 'es',
};

const exercise: Record<string, unknown> = {
  _id: 'nl-es.A1.w.0001',
  courseId: 'nl-es',
  level: 'A1',
  skill: 'writing',
  type: 'translate',
  instruction: 'Vertaal naar het Spaans.',
  prompt: { text: 'Ik ben student.' },
  answers: ['Soy estudiante.'],
};

describe('Course model (data-model.md Course)', () => {
  it('stores a valid course', async () => {
    await Course.create(course);
    const saved = await Course.findById('nl-es').lean();
    expect(saved?.levels).toEqual(['A1', 'A2']);
  });

  it('rejects an invalid scriptDirection and unknown levels', async () => {
    await expect(
      Course.create({ ...course, scriptDirection: 'ttb' } as Record<string, unknown>),
    ).rejects.toThrow();
    await expect(
      Course.create({ ...course, levels: ['A9'] } as Record<string, unknown>),
    ).rejects.toThrow();
  });

  it('requires a name, contentVersion and speechLanguage', async () => {
    for (const field of ['name', 'contentVersion', 'speechLanguage'] as const) {
      const { [field]: _omit, ...rest } = course;
      await expect(Course.create(rest)).rejects.toThrow();
    }
  });
});

describe('Exercise model (data-model.md Exercise)', () => {
  it('stores a valid exercise with defaults', async () => {
    await Exercise.create(exercise);
    const saved = await Exercise.findById(exercise._id).lean();
    expect(saved?.placement).toBe(false);
    expect(saved?.acceptAlso).toEqual([]);
  });

  it('rejects an unknown skill or type', async () => {
    await expect(
      Exercise.create({ ...exercise, skill: 'singing' } as Record<string, unknown>),
    ).rejects.toThrow();
    await expect(
      Exercise.create({ ...exercise, type: 'essay' } as Record<string, unknown>),
    ).rejects.toThrow();
  });

  it('requires at least one answer', async () => {
    await expect(Exercise.create({ ...exercise, answers: [] })).rejects.toThrow();
  });

  it('stores strings NFC-normalised', async () => {
    const decomposed = 'Sí, está bien.'.normalize('NFD');
    await Exercise.create({ ...exercise, answers: [decomposed] });
    const saved = await Exercise.findById(exercise._id).lean();
    expect(saved?.answers[0]).toBe('Sí, está bien.'.normalize('NFC'));
  });

  it('has the indexes from the plan', async () => {
    const indexes = await Exercise.collection.indexes();
    const keys = indexes.map((i) => JSON.stringify(i.key));
    expect(keys).toContain(JSON.stringify({ courseId: 1, level: 1, skill: 1 }));
    expect(keys).toContain(JSON.stringify({ courseId: 1, placement: 1, level: 1 }));
  });
});
