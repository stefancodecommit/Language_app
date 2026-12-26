/** T004 — content format 2: chapter files (002 contracts/content-format.md rules 8–12). */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ALLOWED_LICENCES,
  LessonBlock,
  formatIssue,
  validateChapterFile,
  type Manifest,
} from '../src/index.js';

const FIXTURE = join(import.meta.dirname, '../../../apps/server/tests/fixtures/content-v2/nl-es');
const manifest = JSON.parse(readFileSync(join(FIXTURE, 'manifest.json'), 'utf8')) as Manifest;
const load = (name: string) =>
  JSON.parse(readFileSync(join(FIXTURE, 'A1', name), 'utf8')) as Record<string, unknown> & {
    lesson: Record<string, unknown> & {
      vocabulary: Record<string, unknown>[];
      text: Record<string, unknown>;
    };
    exercises: Record<string, unknown>[];
    review: Record<string, unknown>;
    sources: Record<string, unknown>[];
  };
const FILE = 'nl-es/A1/02-familie.json';
const check = (data: unknown, level: 'A1' | 'B2' = 'A1') =>
  validateChapterFile(data, { file: FILE, manifest, level });
const messages = (data: unknown, level?: 'A1' | 'B2') => check(data, level).issues.map(formatIssue);

describe('chapter file (format 2)', () => {
  it('accepts a valid chapter', () => {
    const r = check(load('02-familie.json'));
    expect(r.issues).toEqual([]);
    expect(r.chapter).toMatchObject({
      id: 'nl-es.A1.familie',
      number: 2,
      title: 'Familie',
      review: { status: 'reviewed', reviewer: 'AB' },
    });
    expect(r.chapter!.exercises).toHaveLength(4);
    expect(r.chapter!.lesson.vocabulary[0]!.id).toBe('nl-es.A1.familie.v.001');
  });

  it('knows all lesson block types', () => {
    for (const b of [
      { type: 'p', text: 'Tekst met {{palabra}}.' },
      { type: 'list', items: ['a', 'b'] },
      { type: 'table', head: ['nl', 'es'], rows: [['ik ben', '{{soy}}']] },
      { type: 'example', target: 'Soy Ana.', translation: 'Ik ben Ana.' },
      { type: 'tip', text: 'Let op.' },
    ]) {
      expect(LessonBlock.safeParse(b).success, b.type).toBe(true);
    }
    expect(LessonBlock.safeParse({ type: 'html', html: '<b>x</b>' }).success).toBe(false);
  });

  it('rule 8: ids and course/level must agree with the file', () => {
    const c = load('02-familie.json');
    c.id = 'nl-es.A2.familie';
    expect(messages(c)).toContain(`${FILE} › id: must be "nl-es.A1.<slug>"`);
    const d = load('02-familie.json');
    d.lesson.vocabulary[0]!.id = 'nl-es.A1.other.v.001';
    expect(messages(d)).toContain(
      `${FILE} › nl-es.A1.other.v.001 › id: must be "nl-es.A1.familie.v.<3 digits>"`,
    );
    const e = load('02-familie.json');
    e.exercises[1]!.id = 'nl-es.A1.familie.r.009';
    expect(messages(e)).toContain(
      `${FILE} › nl-es.A1.familie.r.009 › id: skill letter must be "w" for skill writing`,
    );
  });

  it('rule 9: all lesson parts, with audio and translations', () => {
    const a = load('02-familie.json');
    delete (a.lesson as Record<string, unknown>).text;
    expect(messages(a).some((m) => m.includes('lesson.text'))).toBe(true);
    const b = load('02-familie.json');
    b.lesson.vocabulary = [];
    expect(messages(b).some((m) => m.includes('lesson.vocabulary'))).toBe(true);
    const c = load('02-familie.json');
    delete (c.lesson.text.lines as Record<string, unknown>[])[0]!.translation;
    expect(messages(c).some((m) => m.includes('lesson.text.lines.0.translation'))).toBe(true);
  });

  it('rule 10: exercises for all four skills', () => {
    const c = load('02-familie.json');
    c.exercises = c.exercises.filter((e) => e.skill !== 'speaking');
    expect(messages(c)).toContain(`${FILE} › exercises: needs at least one speaking exercise`);
  });

  it('rule 11: a reviewed chapter needs reviewer and date; B2+ a C1/C2 reviewer', () => {
    const c = load('02-familie.json');
    delete c.review.reviewer;
    expect(messages(c)).toContain(`${FILE} › review.reviewer: required when status is "reviewed"`);
    const b2 = load('02-familie.json');
    b2.id = 'nl-es.B2.familie';
    b2.level = 'B2';
    for (const v of b2.lesson.vocabulary) v.id = String(v.id).replace('.A1.', '.B2.');
    for (const e of b2.exercises) e.id = String(e.id).replace('.A1.', '.B2.');
    expect(messages(b2, 'B2')).toContain(
      `${FILE} › review.reviewerLevel: must be C1 or C2 for B2–C2 chapters`,
    );
    b2.review.reviewerLevel = 'C2';
    expect(check(b2, 'B2').issues).toEqual([]);
  });

  it('rule 11: an AI-checked chapter needs a date and has no reviewer', () => {
    const c = load('02-familie.json');
    c.review = { status: 'ai-checked', aiDrafted: true, date: '2026-12-26' };
    expect(check(c).issues).toEqual([]);
    c.review = { status: 'ai-checked', aiDrafted: true, reviewer: 'AB' };
    expect(messages(c)).toEqual([
      `${FILE} › review.date: required when status is "ai-checked"`,
      `${FILE} › review.reviewer: only for a review by a person (status "reviewed")`,
    ]);
  });

  it('rule 12: sources are listed and have an allowed licence', () => {
    const c = load('02-familie.json');
    c.exercises[0]!.sourceId = 'nope';
    expect(messages(c)).toContain(
      `${FILE} › nl-es.A1.familie.r.001 › sourceId: no source "nope" in this chapter`,
    );
    const d = load('02-familie.json');
    d.sources[0]!.licence = 'CC-BY-NC-4.0';
    expect(messages(d).some((m) => m.includes('sources.0.licence'))).toBe(true);
    expect(ALLOWED_LICENCES).toEqual([
      'CC0-1.0',
      'CC-BY-2.0-FR',
      'CC-BY-4.0',
      'CC-BY-SA-4.0',
      'public-domain',
    ]);
  });

  it('warns about a chapter without a placement item', () => {
    const c = load('02-familie.json');
    for (const e of c.exercises) e.placement = false;
    const r = check(c);
    expect(r.issues).toEqual([]);
    expect(r.warnings.map(formatIssue)).toContain(
      `${FILE} › exercises: no placement item in this chapter`,
    );
  });
});
