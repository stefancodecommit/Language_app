/** T053 — exercise selection for a session (FR-006, data-model.md Session.exerciseIds). */
import { describe, expect, it } from 'vitest';
import { SKILLS, type Skill } from '@langapp/shared';
import {
  DEFAULT_SESSION_SIZE,
  selectExercises,
  type PoolItem,
} from '../../src/services/sessions/select.js';

/** A small deterministic random generator so failures can be reproduced. */
function seeded(seed: number) {
  return () => {
    seed = (seed * 1103515245 + 12345) % 2 ** 31;
    return seed / 2 ** 31;
  };
}

function pool(perSkill: Partial<Record<Skill, number>>): PoolItem[] {
  return Object.entries(perSkill).flatMap(([skill, n]) =>
    Array.from({ length: n }, (_, i) => ({ id: `${skill}-${i}`, skill: skill as Skill })),
  );
}

const skillsOf = (ids: string[], items: PoolItem[]) =>
  new Set(ids.map((id) => items.find((p) => p.id === id)!.skill));

describe('selectExercises', () => {
  it('picks the default number of unique exercises', () => {
    const items = pool({ reading: 5, writing: 5, listening: 5, speaking: 5 });
    for (let s = 1; s <= 20; s++) {
      const { exerciseIds } = selectExercises({ pool: items, random: seeded(s) });
      expect(exerciseIds).toHaveLength(DEFAULT_SESSION_SIZE);
      expect(new Set(exerciseIds).size).toBe(exerciseIds.length);
      expect(DEFAULT_SESSION_SIZE).toBeGreaterThanOrEqual(10);
      expect(DEFAULT_SESSION_SIZE).toBeLessThanOrEqual(20);
    }
  });

  it('includes every available skill, so two consecutive sessions cover all four', () => {
    const items = pool({ reading: 10, writing: 10, listening: 2, speaking: 1 });
    for (let s = 1; s <= 30; s++) {
      const first = selectExercises({ pool: items, random: seeded(s) }).exerciseIds;
      const second = selectExercises({ pool: items, random: seeded(s + 100) }).exerciseIds;
      expect(skillsOf(first, items).size).toBeGreaterThanOrEqual(3);
      expect(new Set([...skillsOf(first, items), ...skillsOf(second, items)])).toEqual(
        new Set(SKILLS),
      );
    }
  });

  it('gives a shorter session without repeats when the level has too few exercises', () => {
    const items = pool({ reading: 2, writing: 2, listening: 1, speaking: 1 });
    const { exerciseIds } = selectExercises({ pool: items, random: seeded(3) });
    expect([...exerciseIds].sort()).toEqual(items.map((p) => p.id).sort());
  });

  it('works with an empty review list', () => {
    const items = pool({ reading: 5, writing: 5, listening: 5, speaking: 5 });
    const r = selectExercises({ pool: items, reviewIds: [], random: seeded(1) });
    expect(r.reviewExerciseIds).toEqual([]);
  });

  it('includes due review items, at most 30% of the session, and marks them', () => {
    const items = pool({ reading: 5, writing: 5, listening: 5, speaking: 5 });
    const reviewIds = ['reading-0', 'writing-1', 'listening-2', 'speaking-3', 'reading-4', 'nope'];
    const r = selectExercises({ pool: items, reviewIds, random: seeded(2) });
    expect(r.reviewExerciseIds).toEqual(['reading-0', 'writing-1', 'listening-2']);
    for (const id of r.reviewExerciseIds) expect(r.exerciseIds).toContain(id);
    expect(new Set(r.exerciseIds).size).toBe(r.exerciseIds.length);
  });
});
