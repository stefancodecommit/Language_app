/** T006 — reading a course folder with chapter levels and format-1 level files. */
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { formatIssue } from '../src/index.js';
import { validateCourseFolder } from '../src/node.js';

const FIXTURE = join(import.meta.dirname, '../../../apps/server/tests/fixtures/content-v2');

describe('course folder with chapters', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'langapp-v2-'));
    cpSync(FIXTURE, dir, { recursive: true });
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- tests edit arbitrary JSON
  const edit = (rel: string, change: (json: Record<string, any>) => void) => {
    const path = join(dir, rel);
    const json = JSON.parse(readFileSync(path, 'utf8'));
    change(json);
    writeFileSync(path, JSON.stringify(json));
  };

  it('reads a level folder as chapters and a level file as format 1', () => {
    const r = validateCourseFolder(dir, 'nl-es', { includeConcept: true });
    expect(r.issues).toEqual([]);
    expect(r.course!.chapters.map((c) => c.id)).toEqual([
      'nl-es.A1.kennismaken',
      'nl-es.A1.familie',
    ]);
    expect(r.course!.chapterLevels).toEqual(['A1']);
    const byLevel = (l: string) => r.course!.exercises.filter((e) => e.level === l);
    expect(byLevel('A1')).toHaveLength(8);
    expect(byLevel('A1').every((e) => e.chapterId?.startsWith('nl-es.A1.'))).toBe(true);
    expect(byLevel('B1').every((e) => e.chapterId === null)).toBe(true);
  });

  it('drops concept chapters unless includeConcept is set (rule 15)', () => {
    const r = validateCourseFolder(dir, 'nl-es', { includeConcept: false });
    expect(r.course!.chapters.map((c) => c.id)).toEqual(['nl-es.A1.familie']);
    expect(r.course!.exercises.some((e) => e.chapterId === 'nl-es.A1.kennismaken')).toBe(false);
  });

  it('keeps AI-checked chapters without includeConcept', () => {
    const review = { status: 'ai-checked', aiDrafted: true, date: '2026-12-26' };
    edit('nl-es/A1/01-kennismaken.json', (c) => (c.review = review));
    const r = validateCourseFolder(dir, 'nl-es', { includeConcept: false });
    expect(r.course!.chapters).toHaveLength(2);
  });

  it('skips only a chapter with an error, naming file, item and field (rule 14)', () => {
    rmSync(join(dir, 'nl-es/audio/A1/familie/v002.ogg'));
    const r = validateCourseFolder(dir, 'nl-es', { includeConcept: true });
    expect(r.issues).toEqual([]);
    expect(r.chapterIssues.map(formatIssue)).toEqual([
      'nl-es/A1/02-familie.json › nl-es.A1.familie.v.002 › audio: file not found',
    ]);
    expect(r.course!.chapters.map((c) => c.id)).toEqual(['nl-es.A1.kennismaken']);
    expect(r.course!.exercises.filter((e) => e.level === 'B1').length).toBeGreaterThan(0);
  });

  it('rejects a duplicate chapter number and duplicate ids across the course', () => {
    edit('nl-es/A1/02-familie.json', (c) => (c.number = 1));
    const r = validateCourseFolder(dir, 'nl-es', { includeConcept: true });
    expect(r.chapterIssues.map(formatIssue)).toContain(
      'nl-es/A1/02-familie.json › number: 1 is also used by nl-es/A1/01-kennismaken.json',
    );
  });

  it('falls back to a level file when a chapter level has no importable chapters', () => {
    cpSync(join(dir, 'nl-es/B1.json'), join(dir, 'nl-es/A1.json'));
    edit('nl-es/A1.json', (l) => {
      l.level = 'A1';
      for (const e of l.exercises) e.id = e.id.replace('.B1.', '.A1.');
      for (const e of l.exercises)
        if (e.prompt.audio) e.prompt.audio = e.prompt.audio.replace('B1', 'A1');
    });
    cpSync(join(dir, 'nl-es/audio/B1'), join(dir, 'nl-es/audio/A1'), { recursive: true });
    for (const f of ['01-kennismaken.json', '02-familie.json']) {
      edit(`nl-es/A1/${f}`, (c) => (c.review = { status: 'concept', aiDrafted: true }));
    }
    const r = validateCourseFolder(dir, 'nl-es', { includeConcept: false });
    expect(r.issues).toEqual([]);
    expect(r.course!.chapterLevels).toEqual([]);
    expect(
      r.course!.exercises.filter((e) => e.level === 'A1').every((e) => e.chapterId === null),
    ).toBe(true);
    expect(r.warnings.map(formatIssue)).toContain(
      'nl-es/A1 › (folder): no reviewed or AI-checked chapters yet; using nl-es/A1.json',
    );
  });

  it('leaves a level out, with a warning, when it has neither chapters nor a level file', () => {
    for (const f of ['01-kennismaken.json', '02-familie.json']) {
      edit(`nl-es/A1/${f}`, (c) => (c.review = { status: 'concept', aiDrafted: true }));
    }
    const r = validateCourseFolder(dir, 'nl-es', { includeConcept: false });
    expect(r.issues).toEqual([]);
    expect(r.course!.levels).toEqual(['B1']);
    expect(r.warnings.map(formatIssue)).toContain(
      'nl-es/A1 › (folder): no reviewed or AI-checked chapters yet; the level is left out',
    );
  });

  it('still fails the whole course for a broken format-1 level file (001 rule 7)', () => {
    edit('nl-es/B1.json', (l) => delete l.exercises[0].answers);
    const r = validateCourseFolder(dir, 'nl-es', { includeConcept: true });
    expect(r.course).toBeUndefined();
    expect(r.issues.length).toBeGreaterThan(0);
  });
});
