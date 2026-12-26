/** T120 — the speech evaluation (SC-008) with a fake recogniser. */
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { SpeechRecogniser } from '../../apps/server/src/services/speech/index.js';
import { runSpeechEval, THRESHOLDS } from './speech.js';

const WAV = Buffer.concat([
  Buffer.from('RIFF'),
  Buffer.alloc(4),
  Buffer.from('WAVE'),
  Buffer.alloc(100),
]);

describe('runSpeechEval', () => {
  let dir: string;
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('reports, per threshold, correct answers marked correct, retries and false accepts', async () => {
    dir = mkdtempSync(join(tmpdir(), 'langapp-speech-eval-'));
    const fixtures = join(dir, 'fixtures');
    const out = join(dir, 'out');
    // Four recordings: three spoken correctly (one recognised with low confidence), one wrong.
    const recordings = [
      {
        file: 'a.wav',
        exerciseId: 'nl-es.A1.kennismaken.s.001',
        spokenCorrectly: true,
        speaker: 'S1',
      },
      {
        file: 'b.wav',
        exerciseId: 'nl-es.A1.kennismaken.s.002',
        spokenCorrectly: true,
        speaker: 'S2',
      },
      {
        file: 'c.wav',
        exerciseId: 'nl-es.A1.kennismaken.s.003',
        spokenCorrectly: true,
        speaker: 'S1',
      },
      {
        file: 'd.wav',
        exerciseId: 'nl-es.A1.kennismaken.s.001',
        spokenCorrectly: false,
        speaker: 'S2',
      },
    ];
    const { mkdirSync } = await import('node:fs');
    mkdirSync(fixtures, { recursive: true });
    for (const r of recordings) writeFileSync(join(fixtures, r.file), WAV);
    writeFileSync(join(fixtures, 'manifest.json'), JSON.stringify({ recordings }));

    const heard: Record<string, { text: string; confidence: number }> = {
      'a.wav': { text: 'Buenos días', confidence: 0.9 },
      'b.wav': { text: 'Me llamo Pablo', confidence: 0.35 },
      'c.wav': { text: 'Soy holandés', confidence: 0.8 },
      'd.wav': { text: 'Buenas noches', confidence: 0.9 },
    };
    let current = '';
    const recogniser: SpeechRecogniser = { transcribe: async () => heard[current]! };
    const summary = await runSpeechEval({
      fixturesDir: fixtures,
      contentDir: join(import.meta.dirname, '../../content'),
      recogniser,
      onFile: (f) => (current = f),
      outDir: out,
      now: new Date('2026-12-24T10:00:00Z'),
    });

    expect(summary.count).toBe(4);
    const at = (t: number) => summary.thresholds.find((x) => x.threshold === t)!;
    // At 0.30 nothing is uncertain: all three correct ones count, the wrong one is rejected.
    expect(at(0.3)).toMatchObject({ correctMarkedCorrect: 100, askedToRetry: 0, wrongAccepted: 0 });
    // At 0.45 the low-confidence one is asked to try again.
    expect(at(0.45)).toMatchObject({ correctMarkedCorrect: 67, askedToRetry: 25 });
    expect(THRESHOLDS).toContain(0.45);
    const files = readdirSync(out).sort();
    expect(files).toEqual(['speech-2026-12-24.json', 'speech-2026-12-24.md']);
    expect(readFileSync(join(out, files[1]!), 'utf8')).toContain('SC-008');
  });

  it('fails clearly without recordings', async () => {
    dir = mkdtempSync(join(tmpdir(), 'langapp-speech-eval-'));
    await expect(
      runSpeechEval({
        fixturesDir: dir,
        contentDir: join(import.meta.dirname, '../../content'),
        recogniser: { transcribe: async () => ({ text: '', confidence: 0 }) },
        outDir: join(dir, 'out'),
      }),
    ).rejects.toThrow(/manifest\.json/);
  });
});
