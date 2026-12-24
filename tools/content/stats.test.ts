/** T121 — content statistics against a target (research R9). */
import { describe, expect, it } from 'vitest';
import { join } from 'node:path';
import { courseStats, formatStats, meetsTarget } from './stats.js';

const CONTENT = join(import.meta.dirname, '../../content');

describe('content statistics', () => {
  it('counts exercises per level and skill for a course', () => {
    const s = courseStats(CONTENT, 'nl-es');
    expect(s.levels.map((l) => l.level)).toEqual(['A1', 'A2', 'B1', 'B2', 'C1', 'C2']);
    const a1 = s.levels[0]!;
    expect(a1.total).toBe(20);
    expect(a1.perSkill).toEqual({ reading: 5, writing: 5, listening: 5, speaking: 5 });
    expect(a1.placement).toBe(12);
    expect(s.total).toBe(120);
  });

  it('checks the target: at least N per level and a share per skill', () => {
    const s = courseStats(CONTENT, 'nl-es');
    expect(meetsTarget(s, { perLevel: 20, skillShare: 0.2 }).ok).toBe(true);
    const r = meetsTarget(s, { perLevel: 200, skillShare: 0.2 });
    expect(r.ok).toBe(false);
    expect(r.problems[0]).toBe('nl-es A1: 20 exercises, target 200');
    expect(meetsTarget(s, { perLevel: 20, skillShare: 0.3 }).problems).toContain(
      'nl-es A1: reading 25% of exercises, target 30%',
    );
  });

  it('prints a readable table', () => {
    const text = formatStats(courseStats(CONTENT, 'nl-es'));
    expect(text).toContain('Level');
    expect(text).toMatch(/A1\s+20\s+5\s+5\s+5\s+5\s+12/);
    expect(text).toMatch(/Total\s+120/);
  });
});
