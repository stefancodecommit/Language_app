import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { cpSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generateAudio, piperSynthesize, planAudioJobs, type AudioJob } from './generate-audio.js';

const FIXTURES = join(import.meta.dirname, '../../apps/server/tests/fixtures/content');

describe('npm run content:audio', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'langapp-audio-'));
    cpSync(FIXTURES, dir, { recursive: true });
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('skips audio files that already exist', async () => {
    const synthesize = vi.fn(async () => undefined);
    const result = await generateAudio(dir, { synthesize });
    expect(result).toEqual({ generated: 0, skipped: 1 });
    expect(synthesize).not.toHaveBeenCalled();
  });

  it('plans a job for each missing audio file, using the transcript and course language', () => {
    rmSync(join(dir, 'nl-es/audio/A1/nl-es.A1.l.0001.ogg'));
    expect(planAudioJobs(dir)).toEqual([
      {
        text: 'Son las tres y media.',
        lang: 'es',
        out: join(dir, 'nl-es/audio/A1/nl-es.A1.l.0001.ogg'),
      },
    ]);
  });

  it('generates the missing files in one batch', async () => {
    rmSync(join(dir, 'nl-es/audio/A1/nl-es.A1.l.0001.ogg'));
    const synthesize = vi.fn(async (jobs: AudioJob[]) => {
      expect(jobs).toHaveLength(1);
    });
    const result = await generateAudio(dir, { synthesize });
    expect(result).toEqual({ generated: 1, skipped: 0 });
    expect(synthesize).toHaveBeenCalledOnce();
  });

  it('fails with a clear message when Piper cannot be started', async () => {
    const run = vi.fn(() => {
      const e = new Error('spawn uvx ENOENT') as NodeJS.ErrnoException;
      e.code = 'ENOENT';
      throw e;
    });
    await expect(
      piperSynthesize([{ text: 'Hola', lang: 'es', out: join(dir, 'x.ogg') }], { run }),
    ).rejects.toThrow(/Piper TTS could not be started.*uv/s);
    expect(existsSync(join(dir, 'x.ogg'))).toBe(false);
  });

  it('refuses a language without a configured voice', async () => {
    await expect(
      piperSynthesize([{ text: 'Szia', lang: 'xx', out: join(dir, 'x.ogg') }], { run: vi.fn() }),
    ).rejects.toThrow(/No Piper voice configured for "xx"/);
  });
});
