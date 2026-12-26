/** T057 — content statistics against targets.json (002 FR-020, FR-021, research C4). */
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Targets } from '@langapp/shared';
import { courseStats, formatStats, runStats } from './stats.js';
import { runCheckRelease } from './check-release.js';

const FIXTURE = join(import.meta.dirname, '../../apps/server/tests/fixtures/content-v2');
const target = { chapters: 2, wordsPerChapter: 3, exercisesPerChapter: 4, minSkillShare: 0.2 };

describe('content statistics', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'langapp-stats-'));
    cpSync(FIXTURE, dir, { recursive: true });
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const targets = (t: Record<string, object>) =>
    writeFileSync(join(dir, 'nl-es/targets.json'), JSON.stringify(t as Targets));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- tests edit arbitrary JSON
  const edit = (file: string, change: (c: any) => void) => {
    const path = join(dir, 'nl-es/A1', file);
    const json = JSON.parse(readFileSync(path, 'utf8'));
    change(json);
    writeFileSync(path, JSON.stringify(json));
  };
  const review = (file: string) =>
    edit(file, (c) => {
      c.review = { status: 'reviewed', aiDrafted: true, reviewer: 'AB', date: '2026-12-20' };
    });
  const level = (l: string) => courseStats(dir, 'nl-es').levels.find((x) => x.level === l)!;
  const run = () => {
    const out = vi.fn();
    const code = runStats(dir, out);
    return { code, text: out.mock.calls.flat().join('\n') };
  };

  it('counts chapters, words, exercises per skill and reviewed chapters per level', () => {
    const a1 = level('A1');
    expect(a1).toMatchObject({ words: 6, total: 8, reviewed: 1, inRelease: false });
    expect(a1.perSkill).toEqual({ reading: 2, writing: 2, listening: 2, speaking: 2 });
    expect(a1.chapters.map((c) => [c.number, c.title, c.words, c.exercises, c.reviewed])).toEqual([
      [1, 'Kennismaken', 3, 4, false],
      [2, 'Familie', 3, 4, true],
    ]);
    // Format-1 levels stay in the report, without chapters.
    expect(level('B1')).toMatchObject({ chapters: [], words: 0, total: 2 });
  });

  it('compares each chapter with the targets of its level', () => {
    targets({ A1: { ...target, chapters: 10, wordsPerChapter: 30, exercisesPerChapter: 40 } });
    expect(level('A1').problems).toEqual([
      '2 chapters, target 10',
      'chapter 1 Kennismaken: 3 words, target 30',
      'chapter 1 Kennismaken: 4 exercises, target 40',
      'chapter 2 Familie: 3 words, target 30',
      'chapter 2 Familie: 4 exercises, target 40',
      '1 of 2 chapters reviewed or AI-checked',
    ]);
  });

  it('checks the share per skill, with a lower share for speaking when the level allows it', () => {
    const tenth = { ...target, exercisesPerChapter: 0, minSkillShare: 0.25 };
    edit('02-familie.json', (c) => {
      const r = c.exercises[0];
      c.exercises.push({ ...r, id: r.id.replace('001', '002') });
    });
    targets({ A1: tenth });
    expect(level('A1').problems).toContain('chapter 2 Familie: speaking 20%, target 25%');
    targets({ A1: { ...tenth, minSpeakingShare: 0.1 } });
    const problems = level('A1').problems.join('\n');
    expect(problems).not.toContain('speaking');
    expect(problems).toContain('chapter 2 Familie: writing 20%, target 25%');
  });

  it('counts unknown words per chapter', () => {
    edit('02-familie.json', (c) => (c.exercises[1].answers = ['Mi padre es astronauta.']));
    expect(level('A1').chapters.map((c) => c.unknownWords)).toEqual([0, 1]);
    expect(level('A1').unknownWords).toBe(1);
  });

  it('exits 1 only when a level in release misses its targets', () => {
    targets({ A1: { ...target, chapters: 10 } });
    expect(run().code).toBe(0);
    expect(run().text).toContain('A1 (not in release): 2 chapters, target 10');

    targets({ A1: { ...target, inRelease: true }, B1: { ...target, chapters: 14 } });
    expect(run().code).toBe(1);
    expect(run().text).toContain('A1: 1 of 2 chapters reviewed');
    review('01-kennismaken.json');
    expect(run().code).toBe(0);
  });

  it('exits 1 for chapter errors in a level in release, and does not count that chapter', () => {
    targets({ A1: { ...target, chapters: 1, inRelease: true } });
    review('01-kennismaken.json');
    rmSync(join(dir, 'nl-es/audio/A1/familie/v002.ogg'));
    expect(level('A1').chapters).toHaveLength(1);
    const r = run();
    expect(r.code).toBe(1);
    expect(r.text).toContain('A1: 1 chapter error (npm run content:validate)');
  });

  it('accepts AI-checked chapters in a release, but reports them as such', () => {
    targets({ A1: { ...target, inRelease: true } });
    edit('01-kennismaken.json', (c) => {
      c.review = { status: 'ai-checked', aiDrafted: true, date: '2026-12-26' };
    });
    expect(run().code).toBe(0);
    expect(level('A1').reviewed).toBe(1);
    expect(run().text).toMatch(/1 Kennismaken\s+ai-checked/);
    const out = vi.fn();
    expect(runCheckRelease(dir, { out, err: vi.fn() })).toBe(0);
    expect(out.mock.calls.join('\n')).toContain('nl-es/A1: 1 of 2 chapters only AI-checked');
  });

  it('prints a readable table', () => {
    const text = formatStats(courseStats(dir, 'nl-es'));
    expect(text).toMatch(/A1\s+2\s+1\s+6\s+8\s+2\s+2\s+2\s+2/);
    expect(text).toMatch(/1 Kennismaken\s+concept/);
    expect(text).toMatch(/2 Familie\s+reviewed/);
  });

  it('release check: every chapter of a level in release must be reviewed (T068)', () => {
    const check = () => {
      const err = vi.fn();
      return { code: runCheckRelease(dir, { out: vi.fn(), err }), text: err.mock.calls.join('\n') };
    };
    targets({ A1: target });
    expect(check().code).toBe(0); // not in release
    targets({ A1: { ...target, chapters: 10, inRelease: true } });
    expect(check()).toMatchObject({ code: 1 });
    expect(check().text).toContain('nl-es/A1/01-kennismaken.json: not reviewed');
    review('01-kennismaken.json');
    expect(check().code).toBe(0); // the size targets are for content:stats
    rmSync(join(dir, 'nl-es/audio/A1/familie/v002.ogg'));
    expect(check().code).toBe(1);
  });
});
