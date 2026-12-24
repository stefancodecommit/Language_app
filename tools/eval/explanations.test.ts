/** T096 — the explanation evaluation (SC-003, SC-004) runs end to end with a fake model. */
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { checkAnswer } from '../../apps/server/src/services/checker/index.js';
import { createFakeExplainer } from '../../apps/server/src/services/explain/fake.js';
import { loadFixtures, percentile, runEval } from './explanations.js';

const fixtures = loadFixtures();

describe('explanation fixtures', () => {
  it('has 50 real mistakes with unique ids and an expected mistake type', () => {
    expect(fixtures.mistakes).toHaveLength(50);
    expect(new Set(fixtures.mistakes.map((m) => m.id)).size).toBe(50);
    for (const m of fixtures.mistakes) expect(m.expectedMistake.length).toBeGreaterThan(5);
  });

  it('every response is really a mistake for the answer checker', () => {
    for (const m of fixtures.mistakes) {
      const r = checkAnswer(m.response, [m.expected], {
        acceptAlso: m.acceptAlso,
        mode: m.skill === 'speaking' ? 'speech' : 'text',
      });
      expect(r.result, `${m.id}: ${m.response}`).not.toBe('correct');
    }
  });
});

describe('runEval', () => {
  let dir: string;
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('writes a review sheet and timings for every mistake', async () => {
    dir = mkdtempSync(join(tmpdir(), 'langapp-eval-'));
    const summary = await runEval({
      fixtures,
      explainer: createFakeExplainer(),
      outDir: dir,
      now: new Date('2026-12-24T10:00:00Z'),
    });
    expect(summary.count).toBe(50);
    expect(summary.failed).toBe(0);
    expect(summary.p95TotalMs).toBeGreaterThanOrEqual(0);
    const files = readdirSync(dir).sort();
    expect(files).toEqual(['explanations-2026-12-24.json', 'explanations-2026-12-24.md']);
    const sheet = readFileSync(join(dir, files[1]!), 'utf8');
    expect(sheet.match(/^### e\d\d/gm)).toHaveLength(50);
    expect(sheet).toContain('Verwachte fout: vervoeging van ser (yo soy)');
    expect(sheet).toContain('- [ ] Fout juist benoemd');
    expect(sheet).toContain('- [ ] Begrijpelijk voor een Nederlandstalige');
    expect(sheet).toContain('SC-003');
    const json = JSON.parse(readFileSync(join(dir, files[0]!), 'utf8'));
    expect(json.results).toHaveLength(50);
    expect(json.results[0]).toMatchObject({
      id: 'e01',
      firstTokenMs: expect.any(Number),
      totalMs: expect.any(Number),
    });
  });

  it('computes percentiles', () => {
    expect(percentile([5, 1, 3, 2, 4], 95)).toBe(5);
    expect(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 50)).toBe(5);
    expect(percentile([], 95)).toBe(0);
  });
});
