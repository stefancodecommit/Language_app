/**
 * Exercise selection for a practice session (T062; FR-006, data-model.md Session.exerciseIds).
 * Every available skill gets a turn before any skill gets a second one, so a session has at least
 * three skills whenever the level has them and two consecutive sessions together cover all four.
 * Mixed sessions (002 T044; FR-013, FR-015) draw from the chapters the learner has opened.
 */
import { levelIndex, type Level, type Skill } from '@langapp/shared';

export type PoolItem = {
  id: string;
  skill: Skill;
  /** From one of the two most recently opened chapters (002 FR-013). */
  recent?: boolean;
  /** Only usable as a review item: a vocabulary word (002 FR-014). */
  reviewOnly?: boolean;
};
/** Ids of all due exercises and vocabulary items of a course, most overdue first. */
export type ReviewProvider = (input: { courseId: string }) => Promise<string[]>;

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

/** The chapters whose exercises count as recent in a mixed session (002 FR-013). */
export const RECENT_CHAPTERS = 2;

/**
 * The opened chapters a mixed session at `level` uses, keeping the given order (most recently
 * opened first): those of the level and below. In a level with chapters the session never falls
 * back to unopened ones, so if only higher chapters were opened it uses those (FR-013). An empty
 * result means: select from the whole level, as in 001.
 */
export function mixedChapters(
  opened: { id: string; level: Level }[],
  level: Level,
  levelHasChapters: boolean,
): string[] {
  const upTo = opened.filter((c) => levelIndex(c.level) <= levelIndex(level));
  return (upTo.length || !levelHasChapters ? upTo : opened).map((c) => c.id);
}

export type MixedExercise = PoolItem & { level: Level; chapterId: string | null };

/** Exercises of `chapters` (most recently opened first), or all exercises when there are none. */
export function mixedPool(exercises: MixedExercise[], chapters: string[]): PoolItem[] {
  const recent = new Set(chapters.slice(0, RECENT_CHAPTERS));
  return exercises
    .filter((e) => !chapters.length || (e.chapterId !== null && chapters.includes(e.chapterId)))
    .map(({ id, skill, chapterId }) => ({
      id,
      skill,
      ...(chapterId !== null && recent.has(chapterId) ? { recent: true } : {}),
    }));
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
  const ordinary = [...byId.values()].filter((p) => !p.reviewOnly);

  // The most overdue items, at most 30% of the session, also when the session is short.
  let review: PoolItem[] = [];
  let target = Math.min(size, ordinary.length);
  for (const id of new Set(input.reviewIds ?? [])) {
    const item = byId.get(id);
    if (!item) continue;
    const next = [...review, item];
    const total = Math.min(size, ordinary.length + next.filter((p) => p.reviewOnly).length);
    if (next.length > Math.floor(total * MAX_REVIEW_SHARE)) break;
    review = next;
    target = total;
  }
  const chosen = [...review];

  const isChosen = new Set(review.map((p) => p.id));
  const rest = shuffle(
    ordinary.filter((p) => !isChosen.has(p.id)),
    random,
  );
  const skillOrder = shuffle([...new Set(rest.map((p) => p.skill))], random);
  /** Adds one exercise of the skill that has had the fewest turns; false when none is left. */
  const addOne = (from: PoolItem[]) => {
    const turns = (skill: Skill) => chosen.filter((p) => p.skill === skill).length;
    const next = skillOrder
      .map((skill) => from.find((p) => p.skill === skill && !isChosen.has(p.id)))
      .filter((p) => p !== undefined)
      .sort((a, b) => turns(a.skill) - turns(b.skill))[0];
    if (!next) return false;
    chosen.push(next);
    isChosen.add(next.id);
    return true;
  };

  // First enough from the two most recently opened chapters, then from everything.
  const recent = rest.filter((p) => p.recent);
  while (
    chosen.length < target &&
    chosen.filter((p) => p.recent).length < Math.ceil(target / 2) &&
    addOne(recent)
  );
  while (chosen.length < target && addOne(rest));

  return {
    exerciseIds: shuffle(chosen, random).map((p) => p.id),
    reviewExerciseIds: review.map((p) => p.id),
  };
}
