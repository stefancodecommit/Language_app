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
});
