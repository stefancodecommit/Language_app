/** T058 — a new chapter file with all required parts (002 research C12). */
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ChapterFileSchema, formatIssue } from '@langapp/shared';
import { validateCourseFolder } from '@langapp/shared/node';
import { createChapter } from './new-chapter.js';

const FIXTURE = join(import.meta.dirname, '../../apps/server/tests/fixtures/content-v2');

describe('npm run content:new-chapter', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'langapp-new-'));
    cpSync(FIXTURE, dir, { recursive: true });
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('creates a concept chapter with the next number and all required parts', () => {
    const path = createChapter(dir, { level: 'A1', slug: 'de-stad' });
    expect(path).toBe(join(dir, 'nl-es/A1/03-de-stad.json'));
    const c = ChapterFileSchema.parse(JSON.parse(readFileSync(path, 'utf8')));
    expect(c).toMatchObject({
      id: 'nl-es.A1.de-stad',
      number: 3,
      title: 'De stad',
      review: { status: 'concept' },
    });
    expect((c.exercises as { skill: string }[]).map((e) => e.skill).sort()).toEqual([
      'listening',
      'reading',
      'speaking',
      'writing',
    ]);
  });

  it('starts at 1 in a level without chapters', () => {
    expect(createChapter(dir, { level: 'B1', slug: 'werk' })).toBe(
      join(dir, 'nl-es/B1/01-werk.json'),
    );
  });

  it('is reported by the validator only for placeholders and missing audio', () => {
    createChapter(dir, { level: 'A1', slug: 'wonen' });
    const r = validateCourseFolder(dir, 'nl-es', { includeConcept: true });
    expect(r.issues).toEqual([]);
    const found = r.chapterIssues.map(formatIssue);
    expect(found).toContain('nl-es/A1/03-wonen.json › goal: placeholder not filled in (TODO)');
    expect(found).toContain(
      'nl-es/A1/03-wonen.json › nl-es.A1.wonen.v.001 › audio: file not found',
    );
    for (const f of found)
      expect(f).toMatch(/(placeholder not filled in \(TODO\)|file not found)$/);
    expect(r.course!.chapters).toHaveLength(2); // the others are still fine
  });

  it('refuses a bad slug, an unknown level or course, and a slug that exists', () => {
    const make = (level: string, slug: string, courseId?: string) => () =>
      createChapter(dir, { level, slug, ...(courseId ? { courseId } : {}) });
    expect(make('A1', 'De Stad')).toThrow(/slug/);
    expect(make('A1', '../x')).toThrow(/slug/);
    expect(make('A2', 'werk')).toThrow(/A2/);
    expect(make('A1', 'werk', 'nl-xx')).toThrow(/nl-xx/);
    expect(make('A1', 'familie')).toThrow(/02-familie\.json/);
    expect(existsSync(join(dir, 'nl-es/A2'))).toBe(false);
  });
});
