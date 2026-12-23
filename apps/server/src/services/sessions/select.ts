/**
 * Exercise selection for a practice session (T062; FR-006, data-model.md Session.exerciseIds).
 * Every available skill gets a turn before any skill gets a second one, so a session has at least
 * three skills whenever the level has them and two consecutive sessions together cover all four.
 */
import type { Skill } from '@langapp/shared';

export type PoolItem = { id: string; skill: Skill };
/** Due review items for a course and level, most overdue first; empty until US4. */
export type ReviewProvider = (input: {
  courseId: string;
  level: string;
  limit: number;
}) => Promise<string[]>;

export const DEFAULT_SESSION_SIZE = 12;
export const MAX_REVIEW_SHARE = 0.3;
export const noReviews: ReviewProvider = async () => [];

function shuffle<T>(list: T[], random: () => number): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

export function selectExercises(input: {
  pool: PoolItem[];
  reviewIds?: string[];
  size?: number;
  random?: () => number;
}): { exerciseIds: string[]; reviewExerciseIds: string[] } {
  const random = input.random ?? Math.random;
  const size = input.size ?? DEFAULT_SESSION_SIZE;
  const byId = new Map(input.pool.map((p) => [p.id, p]));
  const target = Math.min(size, byId.size);

  const reviewExerciseIds = [...new Set(input.reviewIds ?? [])]
    .filter((id) => byId.has(id))
    .slice(0, Math.floor(size * MAX_REVIEW_SHARE));
  const chosen: PoolItem[] = reviewExerciseIds.map((id) => byId.get(id)!);

  const queues = new Map<Skill, PoolItem[]>();
  for (const p of shuffle([...byId.values()], random)) {
    if (reviewExerciseIds.includes(p.id)) continue;
    queues.set(p.skill, [...(queues.get(p.skill) ?? []), p]);
  }
  // Skills not yet covered by review items go first, then round-robin over all skills.
  const covered = new Set(chosen.map((p) => p.skill));
  const order = shuffle([...queues.keys()], random).sort(
    (a, b) => Number(covered.has(a)) - Number(covered.has(b)),
  );
  while (chosen.length < target) {
    for (const skill of order) {
      const next = queues.get(skill)!.shift();
      if (next && chosen.length < target) chosen.push(next);
    }
  }
  return { exerciseIds: shuffle(chosen, random).map((p) => p.id), reviewExerciseIds };
}
