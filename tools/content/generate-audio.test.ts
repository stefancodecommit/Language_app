import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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

  describe('lesson audio (002 T059)', () => {
    const V2 = join(import.meta.dirname, '../../apps/server/tests/fixtures/content-v2');
    const VOICES_JSON = {
      default: 'man',
      dialogue: ['vrouw', 'man'],
      voices: {
        man: { piper: 'es_ES-davefx-medium' },
        vrouw: { piper: 'es_ES-sharvard-medium', speaker: 1 },
      },
    };
    const man = { piper: 'es_ES-davefx-medium' };
    const vrouw = { piper: 'es_ES-sharvard-medium', speaker: 1 };
    const audio = (name: string) => join(dir, 'nl-es/audio/A1/familie', name);
    const job = (name: string) => planAudioJobs(dir).find((j) => j.out === audio(name));
    beforeEach(() => {
      rmSync(dir, { recursive: true, force: true });
      cpSync(V2, dir, { recursive: true });
      writeFileSync(join(dir, 'nl-es/voices.json'), JSON.stringify(VOICES_JSON));
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- tests edit arbitrary JSON
    const edit = (change: (c: any) => void) => {
      const path = join(dir, 'nl-es/A1/02-familie.json');
      const json = JSON.parse(readFileSync(path, 'utf8'));
      change(json);
      writeFileSync(path, JSON.stringify(json));
    };

    it('plans words, word examples, grammar examples, the text and the exercises', () => {
      expect(planAudioJobs(dir)).toEqual([]); // everything exists
      rmSync(join(dir, 'nl-es/audio/A1/familie'), { recursive: true });
      const jobs = planAudioJobs(dir);
      expect(jobs.map((j) => j.out).sort()).toEqual(
        [
          'g01.ogg',
          'l001.ogg',
          's001.ogg',
          'text.ogg',
          'v001-ex.ogg',
          'v001.ogg',
          'v002-ex.ogg',
          'v002.ogg',
          'v003-ex.ogg',
          'v003.ogg',
        ].map(audio),
      );
      expect(job('v001.ogg')).toEqual({
        text: 'la madre',
        lang: 'es',
        out: audio('v001.ogg'),
        segments: [{ text: 'la madre', voice: man }],
      });
      expect(job('g01.ogg')!.text).toBe('Mi padre es profesor.');
    });

    it('gives each speaker of a dialogue a voice, in order of appearance', () => {
      rmSync(audio('text.ogg'));
      expect(job('text.ogg')!.segments).toEqual([
        { text: 'Es mi madre.', voice: vrouw },
        { text: 'Mi padre es profesor.', voice: man },
      ]);
    });

    it('uses the voices named in the chapter', () => {
      rmSync(audio('text.ogg'));
      edit((c) => (c.lesson.text.voices = { Ana: 'man', Luis: 'vrouw' }));
      expect(job('text.ogg')!.segments!.map((s) => s.voice)).toEqual([man, vrouw]);
      edit((c) => (c.lesson.text.voices = { Ana: 'robot' }));
      expect(() => planAudioJobs(dir)).toThrow(/voice "robot".*voices\.json/);
    });

    it('uses the voice that voices.json gives a single file', () => {
      rmSync(audio('l001.ogg'));
      rmSync(audio('s001.ogg'));
      const files = { 'audio/A1/familie/l001.ogg': 'vrouw' };
      writeFileSync(join(dir, 'nl-es/voices.json'), JSON.stringify({ ...VOICES_JSON, files }));
      expect(job('l001.ogg')!.segments!.map((s) => s.voice)).toEqual([vrouw]);
      expect(job('s001.ogg')!.segments!.map((s) => s.voice)).toEqual([man]);
    });

    it('does not read placeholders aloud, and reports how many files were kept', async () => {
      rmSync(audio('v001.ogg'));
      const synthesize = vi.fn(async () => undefined);
      expect(await generateAudio(dir, { synthesize })).toEqual({ generated: 1, skipped: 20 });
      edit((c) => (c.lesson.vocabulary[0].term = 'TODO'));
      expect(planAudioJobs(dir)).toEqual([]);
    });

    it('sends all files to Piper in one run, with a voice per segment', async () => {
      rmSync(audio('text.ogg'));
      const run = vi.fn((_cmd: string, _args: string[], _input: string) => ({
        status: 0,
        stderr: '',
      }));
      await piperSynthesize(planAudioJobs(dir), { run });
      expect(run).toHaveBeenCalledOnce();
      expect(JSON.parse(run.mock.calls[0]![2])).toEqual([
        {
          out: audio('text.ogg'),
          segments: [
            { text: 'Es mi madre.', voice: 'es_ES-sharvard-medium', speaker: 1 },
            { text: 'Mi padre es profesor.', voice: 'es_ES-davefx-medium' },
          ],
        },
      ]);
    });
  });
});
