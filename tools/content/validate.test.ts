import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { cpSync, mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runValidate } from './validate.js';

const FIXTURES = join(import.meta.dirname, '../../apps/server/tests/fixtures/content');

describe('npm run content:validate', () => {
  let dir: string;
  const out = vi.fn();
  const err = vi.fn();
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'langapp-validate-'));
    cpSync(FIXTURES, dir, { recursive: true });
    out.mockClear();
    err.mockClear();
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('reports 0 errors and exits 0 for valid content', () => {
    expect(runValidate(dir, { out, err })).toBe(0);
    expect(out.mock.calls.flat().join('\n')).toMatch(/0 errors/);
    expect(err).not.toHaveBeenCalled();
  });

  it('prints each issue in the rule-7 format and exits 1', () => {
    const path = join(dir, 'nl-es/A1.json');
    const json = JSON.parse(readFileSync(path, 'utf8'));
    delete json.exercises[0].answers;
    writeFileSync(path, JSON.stringify(json));
    rmSync(join(dir, 'nl-es/audio/A1/nl-es.A1.l.0001.ogg'));

    expect(runValidate(dir, { out, err })).toBe(1);
    const printed = err.mock.calls.flat().join('\n');
    expect(printed).toContain('nl-es/A1.json › nl-es.A1.w.0001 › answers:');
    expect(out.mock.calls.flat().join('\n')).toMatch(/1 error/);
  });

  it('exits 1 when the folder has no courses', () => {
    const empty = mkdtempSync(join(tmpdir(), 'langapp-empty-'));
    expect(runValidate(empty, { out, err })).toBe(1);
    rmSync(empty, { recursive: true, force: true });
  });

  describe('format 2 (chapters)', () => {
    const V2 = join(import.meta.dirname, '../../apps/server/tests/fixtures/content-v2');
    let v2: string;
    beforeEach(() => {
      v2 = mkdtempSync(join(tmpdir(), 'langapp-validate-v2-'));
      cpSync(V2, v2, { recursive: true });
    });
    afterEach(() => rmSync(v2, { recursive: true, force: true }));

    it('validates concept and reviewed chapters, and prints warnings separately', () => {
      const path = join(v2, 'nl-es/A1/02-familie.json');
      const json = JSON.parse(readFileSync(path, 'utf8'));
      for (const e of json.exercises) e.placement = false;
      writeFileSync(path, JSON.stringify(json));
      expect(runValidate(v2, { out, err })).toBe(0);
      const printed = out.mock.calls.flat().join('\n');
      expect(printed).toContain('nl-es: 2 chapters (A1), 10 exercises, levels A1 B1');
      expect(printed).toContain(
        'warning: nl-es/A1/02-familie.json › exercises: no placement item in this chapter',
      );
      expect(printed).toMatch(/0 errors, 1 warning/);
      expect(err).not.toHaveBeenCalled();
    });

    it('counts chapter errors as errors (exit 1)', () => {
      rmSync(join(v2, 'nl-es/audio/A1/kennismaken/v001.ogg'));
      expect(runValidate(v2, { out, err })).toBe(1);
      expect(err.mock.calls.flat().join('\n')).toContain(
        'nl-es/A1/01-kennismaken.json › nl-es.A1.kennismaken.v.001 › audio: file not found',
      );
    });
  });
});
