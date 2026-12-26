/**
 * Placement staircase (T080; research R8, FR-012/FR-013). Pure functions: given the blocks done
 * so far, decide the next level or the recommendation. Time plays no part (no time limit, WCAG
 * 2.2.1); elapsed time is only recorded.
 */
import {
  LEVELS,
  PLACEMENT_BLOCK_SIZE,
  PLACEMENT_MAX_BLOCKS,
  PLACEMENT_PROBE_SIZE,
  PLACEMENT_START_LEVEL,
  SKILLS,
  levelIndex,
  type Level,
  type PlacementPerSkill,
  type Result,
  type Skill,
} from '@langapp/shared';
import { selectExercises, type PoolItem } from '../sessions/select.js';

export { PLACEMENT_PROBE_SIZE };
export const START_LEVEL: Level = PLACEMENT_START_LEVEL;
export const UP_AT = 75;
export const DOWN_AT = 33;
export const PASS_AT = 60;

export type ScoredAttempt = { skill: Skill; result: Result; points: number };
export type BlockOutcome = { level: Level; attempts: ScoredAttempt[] };
export type Step = { kind: 'continue'; level: Level } | { kind: 'done'; recommendedLevel: Level };

/** Points-based percentage (10/5/0), skipped items left out; null when nothing was scored. */
export function blockPercent(attempts: ScoredAttempt[]): number | null {
  const scored = attempts.filter((a) => a.result !== 'skipped');
  if (!scored.length) return null;
  const points = scored.reduce((n, a) => n + a.points, 0);
  return Math.round((100 * points) / (scored.length * 10));
}

/** Highest level with a block passed at ≥ 60%; A1 when none (spec edge case: all wrong). */
export function recommendLevel(blocks: BlockOutcome[]): Level {
  let best = -1;
  for (const b of blocks) {
    const p = blockPercent(b.attempts);
    if (p !== null && p >= PASS_AT) best = Math.max(best, levelIndex(b.level));
  }
  return LEVELS[Math.max(0, best)]!;
}

export function nextStep(
  blocks: BlockOutcome[],
  opts: {
    /** Recorded only; never used to decide anything (FR-013). */
    elapsedMs?: number;
    /** Whether a level has unused placement items left. */
    available?: (level: Level) => boolean;
  } = {},
): Step {
  const done = (): Step => ({ kind: 'done', recommendedLevel: recommendLevel(blocks) });
  const last = blocks.at(-1);
  if (!last || blocks.length >= PLACEMENT_MAX_BLOCKS) return done();

  const pct = (b: BlockOutcome) => blockPercent(b.attempts);
  const passed = (l: Level) => blocks.some((b) => b.level === l && (pct(b) ?? -1) >= PASS_AT);
  const failed = (l: Level) =>
    blocks.some((b) => b.level === l && pct(b) !== null && pct(b)! < PASS_AT);
  const go = (l: Level): Step =>
    opts.available && !opts.available(l) ? done() : { kind: 'continue', level: l };

  const i = levelIndex(last.level);
  const p = pct(last);
  if (p !== null && p >= UP_AT) {
    if (i === LEVELS.length - 1) return done();
    const up = LEVELS[i + 1]!;
    return failed(up) ? done() : go(up); // settled: passed N, failed N+1
  }
  if (p !== null && p <= DOWN_AT) {
    if (i === 0) return done();
    const down = LEVELS[i - 1]!;
    return passed(down) ? done() : go(down);
  }
  // In between: one more block at this level, then stop.
  const previous = blocks.at(-2);
  return previous?.level === last.level ? done() : go(last.level);
}

/** Percentage per skill across all blocks (points-based, skipped left out). */
export function placementPerSkill(blocks: BlockOutcome[]): PlacementPerSkill {
  const all = blocks.flatMap((b) => b.attempts);
  return Object.fromEntries(
    SKILLS.map((s) => [s, blockPercent(all.filter((a) => a.skill === s))]),
  ) as PlacementPerSkill;
}

/** A block of unused items that mixes all available skills (round-robin, research R8). */
export function pickBlock(input: {
  pool: PoolItem[];
  used: Set<string>;
  size?: number;
  random?: () => number;
}): string[] {
  const pool = input.pool.filter((p) => !input.used.has(p.id));
  return selectExercises({
    pool,
    size: input.size ?? PLACEMENT_BLOCK_SIZE,
    ...(input.random ? { random: input.random } : {}),
  }).exerciseIds;
}

export type ProbeItem = PoolItem & { chapterId: string };

/** Whether the level blocks leave room for a chapter probe (002 research C10). */
export function mayProbe(input: { levelBlocks: number; chapters: number }): boolean {
  return input.chapters > 0 && input.levelBlocks < PLACEMENT_MAX_BLOCKS;
}

/**
 * The chapter probe: one unused item per chapter, in chapter order, with the skills taking turns.
 * Chapters without an unused item are passed over. `avoid` is a skill to use only when a chapter
 * has nothing else (speaking without speech recognition).
 */
export function pickProbe(input: {
  chapters: string[];
  pool: ProbeItem[];
  used: Set<string>;
  avoid?: Skill;
  random?: () => number;
}): string[] {
  const random = input.random ?? Math.random;
  const turns = new Map<Skill, number>(SKILLS.map((s) => [s, 0]));
  const cost = (p: ProbeItem) => (p.skill === input.avoid ? Infinity : turns.get(p.skill)!);
  const picked: string[] = [];
  for (const chapterId of input.chapters) {
    if (picked.length >= PLACEMENT_PROBE_SIZE) break;
    const items = input.pool.filter((p) => p.chapterId === chapterId && !input.used.has(p.id));
    if (!items.length) continue;
    const least = Math.min(...items.map(cost));
    const best = items.filter((p) => cost(p) === least);
    const item = best[Math.floor(random() * best.length)]!;
    turns.set(item.skill, turns.get(item.skill)! + 1);
    picked.push(item.id);
  }
  return picked;
}

/**
 * The starting chapter (002 FR-016): the first chapter the learner answered wrong. With nothing
 * wrong it is the chapter after the last one answered right; after the whole level that is the
 * first chapter of the next level, or the last chapter when there is none. Skipped questions say
 * nothing about a chapter. Null for a level without chapters.
 */
export function startingChapter(input: {
  /** The recommended level's chapters, in order. */
  chapters: string[];
  /** The next level's chapters, in order. */
  nextLevel: string[];
  /** Answers per chapter id. */
  evidence: Map<string, ScoredAttempt[]>;
}): string | null {
  const { chapters, nextLevel, evidence } = input;
  if (!chapters.length) return null;
  let lastKnown = -1;
  for (const [i, id] of chapters.entries()) {
    const percent = blockPercent(evidence.get(id) ?? []);
    if (percent === null) continue;
    if (percent < PASS_AT) return id;
    lastKnown = i;
  }
  return chapters[lastKnown + 1] ?? nextLevel[0] ?? chapters.at(-1)!;
}
