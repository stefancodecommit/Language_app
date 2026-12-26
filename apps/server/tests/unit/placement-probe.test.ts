/** T049 — the chapter probe and the starting chapter (002 FR-016, research C10). */
import { describe, expect, it } from 'vitest';
import { SKILLS, type Result, type Skill } from '@langapp/shared';
import {
  PLACEMENT_PROBE_SIZE,
  mayProbe,
  pickProbe,
  startingChapter,
  type ProbeItem,
  type ScoredAttempt,
} from '../../src/services/placement/engine.js';

const chapters = (n: number) => Array.from({ length: n }, (_, i) => `c${i + 1}`);
const items = (chapterId: string, skills: readonly Skill[] = SKILLS): ProbeItem[] =>
  skills.map((skill) => ({ id: `${chapterId}.${skill}`, skill, chapterId }));
const attempt = (result: Result): ScoredAttempt => ({
  skill: 'reading',
  result,
  points: result === 'correct' ? 10 : result === 'almost' ? 5 : 0,
});
const evidence = (results: Record<string, Result>) =>
  new Map(Object.entries(results).map(([c, r]) => [c, [attempt(r)]]));

describe('pickProbe', () => {
  it('asks one item per chapter, in chapter order, with rotating skills', () => {
    const probe = pickProbe({
      chapters: chapters(8),
      pool: chapters(8)
        .reverse()
        .flatMap((c) => items(c)),
      used: new Set(),
    });
    expect(probe.map((id) => id.split('.')[0])).toEqual(chapters(8));
    const perSkill = SKILLS.map((s) => probe.filter((id) => id.endsWith(s)).length);
    expect(perSkill).toEqual([2, 2, 2, 2]);
  });

  it('has at most 10 items', () => {
    expect(PLACEMENT_PROBE_SIZE).toBe(10);
    const probe = pickProbe({
      chapters: chapters(12),
      pool: chapters(12).flatMap((c) => items(c)),
      used: new Set(),
    });
    expect(probe.map((id) => id.split('.')[0])).toEqual(chapters(10));
  });

  it('never repeats an item and passes over chapters without an unused one', () => {
    const probe = pickProbe({
      chapters: chapters(3),
      pool: [...items('c1', ['reading']), ...items('c2', ['reading']), ...items('c3')],
      used: new Set(['c1.reading']),
    });
    expect(probe.map((id) => id.split('.')[0])).toEqual(['c2', 'c3']);
  });

  it('prefers other skills when speaking is not available', () => {
    const probe = pickProbe({
      chapters: chapters(5),
      pool: [...chapters(4).flatMap((c) => items(c)), ...items('c5', ['speaking'])],
      used: new Set(),
      avoid: 'speaking',
    });
    expect(probe.slice(0, 4).some((id) => id.endsWith('speaking'))).toBe(false);
    expect(probe[4]).toBe('c5.speaking');
  });
});

describe('mayProbe', () => {
  it('needs a level with chapters and room within the 8 blocks', () => {
    expect(mayProbe({ levelBlocks: 3, chapters: 10 })).toBe(true);
    expect(mayProbe({ levelBlocks: 7, chapters: 10 })).toBe(true);
    expect(mayProbe({ levelBlocks: 8, chapters: 10 })).toBe(false);
    expect(mayProbe({ levelBlocks: 3, chapters: 0 })).toBe(false);
  });
});

describe('startingChapter', () => {
  const start = (results: Record<string, Result>, next: string[] = ['n1', 'n2'], n = 4) =>
    startingChapter({ chapters: chapters(n), nextLevel: next, evidence: evidence(results) });

  it('is the first chapter whose item was not answered correctly', () => {
    expect(start({ c1: 'correct', c2: 'correct', c3: 'incorrect', c4: 'correct' })).toBe('c3');
    expect(start({ c1: 'correct', c2: 'almost', c3: 'incorrect', c4: 'incorrect' })).toBe('c2');
    expect(start({ c1: 'incorrect', c2: 'incorrect' })).toBe('c1');
  });

  it('is the first chapter of the next level when all are correct, or the last chapter', () => {
    const all = { c1: 'correct', c2: 'correct', c3: 'correct', c4: 'correct' } as const;
    expect(start(all)).toBe('n1');
    expect(start(all, [])).toBe('c4'); // C2, or a next level without chapters
  });

  it('is the first chapter without evidence, and null for a level without chapters', () => {
    expect(start({})).toBe('c1');
    expect(start({}, ['n1'], 0)).toBeNull();
  });

  it('does not hold a skipped question against the learner', () => {
    expect(start({ c1: 'skipped', c2: 'correct', c3: 'incorrect' })).toBe('c3');
    expect(start({ c1: 'skipped', c2: 'skipped' })).toBe('c1');
  });

  it('continues after the last proven chapter when later ones were not asked', () => {
    expect(start({ c1: 'correct', c2: 'correct' })).toBe('c3');
  });
});
