/** T081 — review document: one page per level with every text, its audio and room for corrections. */
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { reviewDocument, runReviewDoc } from './review-doc.js';

const FIXTURE = join(import.meta.dirname, '../../apps/server/tests/fixtures/content-v2');

describe('review document', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'langapp-review-'));
    cpSync(FIXTURE, dir, { recursive: true });
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const file = () => join(dir, 'nl-es/A1/01-kennismaken.json');
  const chapter = () => JSON.parse(readFileSync(file(), 'utf8'));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- tests edit arbitrary JSON
  const edit = (change: (c: any) => void) => {
    const json = chapter();
    change(json);
    writeFileSync(file(), JSON.stringify(json));
  };
  const make = () => reviewDocument(dir, 'nl-es', 'A1');

  it('has a correction field for every word, text line, explanation block and exercise', () => {
    const { html } = make();
    const c = chapter();
    const ids = [
      ...c.lesson.vocabulary.map((v: { id: string }) => v.id),
      ...c.exercises.map((e: { id: string }) => e.id),
      ...c.lesson.text.lines.map((_: unknown, i: number) => `${c.id}.text.${i + 1}`),
      ...c.lesson.grammar.blocks.map((_: unknown, i: number) => `${c.id}.grammar.${i + 1}`),
    ];
    for (const id of ids) expect(html).toContain(`<textarea data-item="${id}"`);
  });

  it('contains concept chapters and embeds every audio file it plays', () => {
    const { html, chapters } = make();
    expect(chapters).toBe(2);
    const audio = JSON.parse(
      /<script type="application\/json" id="audio">(.*?)<\/script>/s.exec(html)![1]!,
    );
    const used = [...html.matchAll(/data-audio="([^"]+)"/g)].map((m) => m[1]!);
    expect(used.length).toBeGreaterThan(0);
    for (const u of used) expect(audio[u]).toMatch(/^[A-Za-z0-9+/]+=*$/);
    // Works offline: nothing is loaded from elsewhere.
    expect(html).not.toMatch(/(?:src|href)="(?!#)/);
  });

  it('shows the right answer, other accepted answers and marks Spanish words', () => {
    edit((c) => {
      const w = c.exercises.find((e: { skill: string }) => e.skill === 'writing');
      w.answers = ['Me llamo Eva.'];
      w.acceptAlso = ['Yo me llamo Eva.'];
      c.lesson.grammar.blocks = [{ type: 'p', text: 'Zeg {{soy}} hier.' }];
    });
    const { html } = make();
    expect(html).toContain('Me llamo Eva.');
    expect(html).toContain('Yo me llamo Eva.');
    expect(html).toContain('Zeg <span lang="es">soy</span> hier.');
  });

  it('shows markup in the content as plain text', () => {
    edit((c) => {
      c.lesson.vocabulary[0].meaning = '<img src=x onerror=alert(1)></script>';
      c.title = '</script><b>x';
    });
    const { html } = make();
    expect(html).not.toContain('<img');
    expect(html).not.toContain('</script><b>');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
  });

  it('gives another version when the content changes', () => {
    const before = make().version;
    expect(make().version).toBe(before);
    edit((c) => (c.goal = 'Iets anders'));
    expect(make().version).not.toBe(before);
  });

  it('writes the file, and refuses a level that has chapter errors or no chapters', () => {
    const out = vi.fn();
    expect(runReviewDoc(dir, 'nl-es', 'A1', join(dir, 'out'), out)).toBe(0);
    expect(readFileSync(join(dir, 'out/nl-es-A1.html'), 'utf8')).toMatch(/^<!doctype html>/);
    expect(runReviewDoc(dir, 'nl-es', 'B1', join(dir, 'out'), out)).toBe(1);
    edit((c) => delete c.goal);
    expect(runReviewDoc(dir, 'nl-es', 'A1', join(dir, 'out'), out)).toBe(1);
    expect(out.mock.calls.flat().join('\n')).toContain('01-kennismaken.json');
  });
});
