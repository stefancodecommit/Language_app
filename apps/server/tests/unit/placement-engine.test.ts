/** T073 — the placement staircase (research R8; FR-012, FR-013). */
import { describe, expect, it } from 'vitest';
import { LEVELS, SKILLS, levelIndex, type Level, type Result, type Skill } from '@langapp/shared';
import {
  blockPercent,
  nextStep,
  pickBlock,
  placementPerSkill,
  recommendLevel,
  START_LEVEL,
  type BlockOutcome,
} from '../../src/services/placement/engine.js';

const ROUND: Skill[] = ['reading', 'writing', 'listening', 'speaking', 'reading', 'writing'];
const block = (level: Level, results: Result[]): BlockOutcome => ({
  level,
  attempts: results.map((result, i) => ({
    skill: ROUND[i % ROUND.length]!,
    result,
    points: result === 'correct' ? 10 : result === 'almost' ? 5 : 0,
  })),
});
const right = (level: Level, n = 6) => block(level, Array(n).fill('correct'));
const wrong = (level: Level, n = 6) => block(level, Array(n).fill('incorrect'));
const mixed = (level: Level, nRight: number) =>
  block(level, [...Array(nRight).fill('correct'), ...Array(6 - nRight).fill('incorrect')]);

/** Runs a whole test for a learner who answers right up to `knows` (null: knows nothing). */
function simulate(knows: Level | null, elapsedMs = 0) {
  const blocks: BlockOutcome[] = [];
  let level: Level = START_LEVEL;
  for (let guard = 0; guard < 20; guard++) {
    const ok = knows !== null && levelIndex(level) <= levelIndex(knows);
    blocks.push(ok ? right(level) : wrong(level));
    const step = nextStep(blocks, { elapsedMs });
    if (step.kind === 'done') return { blocks, recommended: step.recommendedLevel };
    level = step.level;
  }
  throw new Error('did not stop');
}

describe('placement engine', () => {
  it('starts at A2', () => {
    expect(START_LEVEL).toBe('A2');
  });

  it('moves up at ≥ 75%, down at ≤ 33%, otherwise one more block at the same level', () => {
    expect(nextStep([mixed('A2', 5)])).toEqual({ kind: 'continue', level: 'B1' }); // 83%
    expect(nextStep([mixed('B1', 2)])).toEqual({ kind: 'continue', level: 'A2' }); // 33%
    expect(nextStep([mixed('B1', 3)])).toEqual({ kind: 'continue', level: 'B1' }); // 50%
    expect(nextStep([mixed('B1', 3), mixed('B1', 4)])).toEqual({
      kind: 'done',
      recommendedLevel: 'B1',
    });
    expect(nextStep([mixed('B1', 3), mixed('B1', 3)])).toEqual({
      kind: 'done',
      recommendedLevel: 'A1',
    });
  });

  it('settles when level N is passed and N+1 failed', () => {
    expect(nextStep([right('A2'), right('B1'), wrong('B2')])).toEqual({
      kind: 'done',
      recommendedLevel: 'B1',
    });
    expect(nextStep([wrong('A2'), right('A1')])).toEqual({ kind: 'done', recommendedLevel: 'A1' });
  });

  it('stops after at most 8 blocks', () => {
    const eight = [
      mixed('A2', 3),
      right('A2'),
      mixed('B1', 3),
      right('B1'),
      mixed('B2', 3),
      right('B2'),
      mixed('C1', 3),
      right('C1'),
    ];
    expect(nextStep(eight).kind).toBe('done');
    for (const knows of [null, ...LEVELS])
      expect(simulate(knows).blocks.length).toBeLessThanOrEqual(8);
  });

  it('never enforces a time limit (elapsed time does not change the outcome)', () => {
    expect(simulate('B1', 10 * 60 * 60 * 1000)).toEqual(simulate('B1', 0));
    expect(nextStep([mixed('B1', 3)], { elapsedMs: Number.MAX_SAFE_INTEGER })).toEqual({
      kind: 'continue',
      level: 'B1',
    });
  });

  it('recommends A1 when everything is wrong and C2 when everything is right', () => {
    expect(simulate(null).recommended).toBe('A1');
    expect(simulate('C2').recommended).toBe('C2');
  });

  it('recommends B1 for a learner who answers right up to B1', () => {
    const r = simulate('B1');
    expect(r.recommended).toBe('B1');
    expect(r.blocks.map((b) => b.level)).toEqual(['A2', 'B1', 'B2']);
  });

  it('recommends each level for a learner who knows exactly that level', () => {
    for (const knows of LEVELS) expect(simulate(knows).recommended).toBe(knows);
  });

  it('is the highest level passed with ≥ 60%', () => {
    expect(recommendLevel([mixed('A2', 4), mixed('B1', 3), mixed('B1', 3)])).toBe('A2');
    expect(recommendLevel([])).toBe('A1');
  });

  it('computes block and per-skill percentages, leaving skipped items out', () => {
    expect(blockPercent(block('A2', ['correct', 'almost', 'incorrect', 'skipped']).attempts)).toBe(
      50,
    );
    expect(blockPercent(block('A2', ['skipped']).attempts)).toBeNull();
    const per = placementPerSkill([
      block('A2', ['correct', 'incorrect', 'correct', 'skipped', 'correct', 'correct']),
    ]);
    expect(per).toEqual({ reading: 100, writing: 50, listening: 100, speaking: null });
  });

  it('picks blocks that, every two blocks, contain all four skills and never repeat items', () => {
    const pool = SKILLS.flatMap((skill) =>
      Array.from({ length: 3 }, (_, i) => ({ id: `${skill}-${i}`, skill })),
    );
    const used = new Set<string>();
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const first = pickBlock({ pool, used, random });
    first.forEach((id) => used.add(id));
    const second = pickBlock({ pool, used, random });
    expect(first).toHaveLength(6);
    expect(second).toHaveLength(6);
    expect(new Set([...first, ...second]).size).toBe(12);
    const skillsIn = (ids: string[]) => new Set(ids.map((id) => id.split('-')[0]));
    expect(skillsIn([...first, ...second]).size).toBe(4);
    expect(skillsIn(first).size).toBe(4);
  });
});
