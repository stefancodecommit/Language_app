/**
 * Chapter progress rules (002 FR-010, data-model.md "State transitions") and chapter-round
 * selection (research C8). Pure functions.
 */
import {
  CHAPTER_PASS_SCORE,
  CHAPTER_ROUND_SIZE,
  LESSON_PARTS,
  SKILLS,
  type LessonPart,
} from '@langapp/shared';
import { selectExercises, type PoolItem } from '../sessions/select.js';

export type ProgressState = {
  status: 'in-progress' | 'finished' | 'skipped';
  partsOpened: Record<LessonPart, Date | null>;
  bestScore: number | null;
  sessions: number;
  finishedAt: Date | null;
};

export type ChapterEvent =
  { type: 'open'; part: LessonPart; at: Date } | { type: 'round'; score: number; at: Date };

export function partsMissing(parts: Record<LessonPart, Date | string | null>): LessonPart[] {
  return LESSON_PARTS.filter((p) => !parts[p]);
}

export function applyChapterEvent(prev: ProgressState | null, event: ChapterEvent): ProgressState {
  const s: ProgressState = prev
    ? { ...prev, partsOpened: { ...prev.partsOpened } }
    : {
        status: 'in-progress',
        partsOpened: { grammar: null, vocabulary: null, text: null },
        bestScore: null,
        sessions: 0,
        finishedAt: null,
      };
  if (event.type === 'open') {
    s.partsOpened[event.part] ??= event.at;
  } else {
    s.sessions += 1;
    s.bestScore = Math.max(s.bestScore ?? 0, event.score);
  }
  if (s.status === 'finished') return s; // never goes back
  const done = partsMissing(s.partsOpened).length === 0 && (s.bestScore ?? 0) >= CHAPTER_PASS_SCORE;
  if (done) {
    s.status = 'finished';
    s.finishedAt = event.at;
  } else {
    s.status = 'in-progress'; // also when a skipped chapter is studied
  }
  return s;
}

/**
 * Up to 20 of a chapter's exercises covering all its skills, preferring ones the learner has not
 * seen in earlier rounds; seen ones fill up when unseen ones run out.
 */
export function selectChapterRound(input: {
  pool: PoolItem[];
  seen: Set<string>;
  size?: number;
  random?: () => number;
}): string[] {
  const size = Math.min(input.size ?? CHAPTER_ROUND_SIZE, input.pool.length);
  const random = input.random ?? Math.random;
  const unseen = input.pool.filter((p) => !input.seen.has(p.id));
  const seen = input.pool.filter((p) => input.seen.has(p.id));
  const picked = selectExercises({ pool: unseen, size, random }).exerciseIds;
  if (picked.length < size) {
    picked.push(...selectExercises({ pool: seen, size: size - picked.length, random }).exerciseIds);
  }
  // Every skill the chapter has must be in the round: swap one in from the seen ones if needed.
  const skillOf = new Map(input.pool.map((p) => [p.id, p.skill]));
  for (const skill of SKILLS) {
    if (picked.some((id) => skillOf.get(id) === skill)) continue;
    const candidate = input.pool.find((p) => p.skill === skill && !picked.includes(p.id));
    if (!candidate) continue;
    // Replace an exercise of the most frequent skill.
    const counts = new Map<string, number>();
    for (const id of picked) counts.set(skillOf.get(id)!, (counts.get(skillOf.get(id)!) ?? 0) + 1);
    const most = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    const index = picked.findLastIndex((id) => skillOf.get(id) === most);
    if (picked.length >= size && index >= 0) picked.splice(index, 1);
    picked.push(candidate.id);
  }
  return picked;
}
