/** T037 — mixed sessions draw from opened chapters, half from the two most recent (002 FR-013, FR-015). */
import { describe, expect, it } from 'vitest';
import type { Level, Skill } from '@langapp/shared';
import { SKILLS } from '@langapp/shared';
import {
  mixedChapters,
  mixedPool,
  selectExercises,
  type MixedExercise,
  type PoolItem,
} from '../../src/services/sessions/select.js';

function seeded(seed: number) {
  return () => {
    seed = (seed * 1103515245 + 12345) % 2 ** 31;
    return seed / 2 ** 31;
  };
}

const chapterExercises = (chapterId: string, perSkill: number, level: Level = 'A1') =>
  SKILLS.flatMap((skill: Skill) =>
    Array.from({ length: perSkill }, (_, i): MixedExercise => ({
      id: `${chapterId}.${skill}.${i}`,
      skill,
      level,
      chapterId,
    })),
  );
const word = (id: string): PoolItem => ({ id, skill: 'writing', reviewOnly: true });

describe('mixedChapters', () => {
  const opened = [
    { id: 'c3', level: 'A2' as Level },
    { id: 'c2', level: 'A1' as Level },
    { id: 'c1', level: 'A1' as Level },
  ];
  it('uses opened chapters of the chosen level and below, most recently opened first', () => {
    expect(mixedChapters(opened, 'A2', true)).toEqual(['c3', 'c2', 'c1']);
    expect(mixedChapters(opened, 'A1', true)).toEqual(['c2', 'c1']);
  });
  it('never falls back to unopened chapters when only higher chapters were opened', () => {
    expect(mixedChapters([opened[0]!], 'A1', true)).toEqual(['c3']);
    expect(mixedChapters([opened[0]!], 'A1', false)).toEqual([]);
  });
});

describe('mixedPool', () => {
  const exercises = ['c1', 'c2', 'c3', 'c4'].flatMap((c) => chapterExercises(c, 2));

  it('has only exercises of opened chapters and marks the two most recently opened', () => {
    const pool = mixedPool(exercises, ['c1', 'c3', 'c2']);
    expect(new Set(pool.map((p) => p.id.split('.')[0]))).toEqual(new Set(['c1', 'c2', 'c3']));
    expect(new Set(pool.filter((p) => p.recent).map((p) => p.id.split('.')[0]))).toEqual(
      new Set(['c1', 'c3']),
    );
  });

  it('is the whole level without opened chapters (001 behaviour)', () => {
    const pool = mixedPool(exercises, []);
    expect(pool).toHaveLength(exercises.length);
    expect(pool.some((p) => p.recent)).toBe(false);
  });
});

describe('selectExercises for mixed sessions', () => {
  const exercises = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6'].flatMap((c) => chapterExercises(c, 10));
  const pool = mixedPool(exercises, ['c6', 'c5', 'c4', 'c3', 'c2', 'c1']);

  it('takes at least half from the two most recent chapters and covers all skills', () => {
    for (let s = 1; s <= 50; s++) {
      const { exerciseIds } = selectExercises({ pool, random: seeded(s) });
      const recent = exerciseIds.filter((id) => /^c[56]\./.test(id));
      expect(exerciseIds).toHaveLength(12);
      expect(recent.length).toBeGreaterThanOrEqual(6);
      expect(new Set(exerciseIds.map((id) => id.split('.')[1]))).toEqual(new Set(SKILLS));
    }
  });

  it('still takes half from recent chapters when all review items are from older ones', () => {
    const words = ['c1.v.1', 'c1.v.2', 'c1.v.3', 'c1.v.4', 'c1.v.5'].map(word);
    for (let s = 1; s <= 50; s++) {
      const r = selectExercises({
        pool: [...pool, ...words],
        reviewIds: words.map((w) => w.id),
        random: seeded(s),
      });
      expect(r.reviewExerciseIds).toEqual(['c1.v.1', 'c1.v.2', 'c1.v.3']);
      expect(r.exerciseIds.filter((id) => /^c[56]\./.test(id)).length).toBeGreaterThanOrEqual(6);
      // Words appear only as review items, never as ordinary exercises.
      expect(r.exerciseIds.filter((id) => id.includes('.v.'))).toHaveLength(3);
    }
  });

  it('keeps review at most 30% of a session that is short because few exercises are opened', () => {
    const small = mixedPool(chapterExercises('c1', 1), ['c1']);
    const words = ['c1.v.1', 'c1.v.2', 'c1.v.3'].map(word);
    const r = selectExercises({
      pool: [...small, ...words],
      reviewIds: words.map((w) => w.id),
      random: seeded(1),
    });
    expect(r.exerciseIds).toHaveLength(5);
    expect(r.reviewExerciseIds).toEqual(['c1.v.1']);
  });
});
