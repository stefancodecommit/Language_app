/** T027 — next step (FR-009) and the chapter level-up rule (FR-011). */
import { describe, expect, it } from 'vitest';
import type { ChapterStatus, Level } from '@langapp/shared';
import {
  chapterLevelUp,
  firstOpenChapter,
  orderChapters,
} from '../../src/services/chapters/overview.js';

const ch = (id: string, level: Level, number: number) => ({ id, level, number });
const statuses = (s: Record<string, ChapterStatus>) => new Map(Object.entries(s));

describe('next step', () => {
  const chapters = [ch('b2', 'A2', 1), ch('a2', 'A1', 2), ch('a1', 'A1', 1), ch('a3', 'A1', 3)];

  it('orders chapters by level, then number', () => {
    expect(orderChapters(chapters).map((c) => c.id)).toEqual(['a1', 'a2', 'a3', 'b2']);
  });

  it('is the first chapter that is neither finished nor skipped', () => {
    expect(firstOpenChapter(chapters, statuses({}))).toBe('a1');
    expect(firstOpenChapter(chapters, statuses({ a1: 'finished', a2: 'in-progress' }))).toBe('a2');
    expect(firstOpenChapter(chapters, statuses({ a1: 'skipped', a2: 'finished' }))).toBe('a3');
    expect(
      firstOpenChapter(
        chapters,
        statuses({ a1: 'finished', a2: 'finished', a3: 'finished', b2: 'finished' }),
      ),
    ).toBeNull();
  });

  it('keeps finished chapters finished when a chapter is inserted before them (stable ids)', () => {
    const renumbered = [
      ch('a1', 'A1', 1),
      ch('new', 'A1', 2),
      ch('a2', 'A1', 3),
      ch('a3', 'A1', 4),
    ];
    const s = statuses({ a1: 'finished', a2: 'finished' });
    expect(firstOpenChapter(renumbered, s)).toBe('new');
    expect(s.get('a2')).toBe('finished');
  });
});

describe('chapter level-up (FR-011)', () => {
  const levels: Level[] = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
  it('suggests the next level when every chapter of the level is finished or skipped', () => {
    expect(chapterLevelUp('A1', ['finished', 'skipped', 'finished'], levels)).toBe('A2');
    expect(chapterLevelUp('A1', ['finished', 'in-progress'], levels)).toBeNull();
    expect(chapterLevelUp('A1', ['finished', 'not-started'], levels)).toBeNull();
  });
  it('never goes past C2 or to a level the course does not have', () => {
    expect(chapterLevelUp('C2', ['finished'], levels)).toBeNull();
    expect(chapterLevelUp('A1', ['finished'], ['A1'])).toBeNull();
  });
  it('does not apply to a level without chapters (the 001 rule does)', () => {
    expect(chapterLevelUp('B1', [], levels)).toBeNull();
  });
});
