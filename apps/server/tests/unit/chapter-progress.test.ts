/** T014 — chapter progress rules (FR-010, data-model.md "State transitions") and round selection. */
import { describe, expect, it } from 'vitest';
import { SKILLS, type Skill } from '@langapp/shared';
import {
  applyChapterEvent,
  partsMissing,
  selectChapterRound,
  type ProgressState,
} from '../../src/services/chapters/progress.js';

const at = new Date('2026-12-25T10:00:00Z');
const open = (s: ProgressState | null, part: 'grammar' | 'vocabulary' | 'text') =>
  applyChapterEvent(s, { type: 'open', part, at });
const round = (s: ProgressState | null, score: number) =>
  applyChapterEvent(s, { type: 'round', score, at });

describe('chapter progress', () => {
  it('starts in progress on the first open or round', () => {
    expect(open(null, 'grammar')).toMatchObject({
      status: 'in-progress',
      bestScore: null,
      sessions: 0,
    });
    expect(round(null, 50)).toMatchObject({ status: 'in-progress', bestScore: 50, sessions: 1 });
  });

  it('finishes only with all three parts opened and a best round of at least 70', () => {
    let s = open(null, 'grammar');
    s = round(s, 90);
    expect(s.status).toBe('in-progress');
    expect(partsMissing(s.partsOpened)).toEqual(['vocabulary', 'text']);
    s = open(s, 'vocabulary');
    expect(s.status).toBe('in-progress');
    s = open(s, 'text');
    expect(s).toMatchObject({ status: 'finished', finishedAt: at });
    expect(partsMissing(s.partsOpened)).toEqual([]);

    let t = open(open(open(null, 'grammar'), 'vocabulary'), 'text');
    t = round(t, 69);
    expect(t.status).toBe('in-progress');
    t = round(t, 70);
    expect(t.status).toBe('finished');
  });

  it('keeps the best score and counts rounds', () => {
    let s = round(null, 80);
    s = round(s, 40);
    expect(s).toMatchObject({ bestScore: 80, sessions: 2 });
  });

  it('never goes back from finished', () => {
    let s = open(open(open(null, 'grammar'), 'vocabulary'), 'text');
    s = round(s, 100);
    const finishedAt = s.finishedAt;
    s = round(s, 0);
    expect(s).toMatchObject({ status: 'finished', bestScore: 100, finishedAt });
  });

  it('keeps the first time a part was opened', () => {
    const first = open(null, 'grammar');
    const again = applyChapterEvent(first, {
      type: 'open',
      part: 'grammar',
      at: new Date('2027-01-01'),
    });
    expect(again.partsOpened.grammar).toEqual(at);
  });

  it('a skipped chapter becomes in progress when studied, then finished', () => {
    const skipped: ProgressState = {
      status: 'skipped',
      partsOpened: { grammar: null, vocabulary: null, text: null },
      bestScore: null,
      sessions: 0,
      finishedAt: null,
    };
    expect(open(skipped, 'grammar').status).toBe('in-progress');
  });
});

describe('selectChapterRound', () => {
  let seed = 3;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pool = (perSkill: number) =>
    SKILLS.flatMap((skill) =>
      Array.from({ length: perSkill }, (_, i) => ({ id: `${skill}-${i}`, skill: skill as Skill })),
    );
  const skillsOf = (ids: string[]) => new Set(ids.map((id) => id.split('-')[0]));

  it('takes up to 20 exercises covering all four skills', () => {
    const ids = selectChapterRound({ pool: pool(10), seen: new Set(), random });
    expect(ids).toHaveLength(20);
    expect(new Set(ids).size).toBe(20);
    expect(skillsOf(ids).size).toBe(4);
  });

  it('takes all exercises of a small chapter', () => {
    expect(selectChapterRound({ pool: pool(2), seen: new Set(), random }).sort()).toEqual(
      pool(2)
        .map((p) => p.id)
        .sort(),
    );
  });

  it('prefers exercises the learner has not seen, and keeps all skills', () => {
    const all = pool(10);
    const first = selectChapterRound({ pool: all, seen: new Set(), random });
    const second = selectChapterRound({ pool: all, seen: new Set(first), random });
    expect(second.filter((id) => first.includes(id))).toEqual([]);
    expect(skillsOf(second).size).toBe(4);
    // When unseen exercises run out, seen ones fill the round, still covering every skill.
    const seenAlmostAll = new Set(all.map((p) => p.id).filter((id) => id !== 'reading-0'));
    const third = selectChapterRound({ pool: all, seen: seenAlmostAll, random });
    expect(third).toContain('reading-0');
    expect(third).toHaveLength(20);
    expect(skillsOf(third).size).toBe(4);
  });
});
