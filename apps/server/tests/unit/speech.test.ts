/** T054 — speech recognition with a mocked whisper-cli (research R5, FR-010). */
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  assessRecognition,
  readNumbers,
  UNCERTAIN_BELOW,
} from '../../src/services/speech/index.js';
import { createWhisperRecogniser, parseWhisperJson } from '../../src/services/speech/whisper.js';
import { createFakeRecogniser } from '../../src/services/speech/fake.js';

const WAV = Buffer.concat([
  Buffer.from('RIFF'),
  Buffer.alloc(4),
  Buffer.from('WAVE'),
  Buffer.alloc(32000),
]);

/** whisper-cli -ojf output with the given tokens. */
function whisperJson(text: string, ps: number[]) {
  return JSON.stringify({
    transcription: [
      {
        text: ` ${text}`,
        tokens: [
          { text: '[_BEG_]', p: 0.99 },
          ...ps.map((p, i) => ({ text: ` w${i}`, p })),
          { text: '[_TT_50]', p: 0.1 },
        ],
      },
    ],
  });
}

describe('parseWhisperJson', () => {
  it('joins segment text and averages word-token probabilities (special tokens ignored)', () => {
    expect(parseWhisperJson(whisperJson('Hola, ¿qué tal?', [0.8, 0.6]))).toEqual({
      text: 'Hola, ¿qué tal?',
      confidence: 0.7,
    });
  });
  it('gives empty text and confidence 0 when nothing was recognised', () => {
    expect(parseWhisperJson(JSON.stringify({ transcription: [] }))).toEqual({
      text: '',
      confidence: 0,
    });
  });
});

describe('createWhisperRecogniser', () => {
  let dir: string;
  let calls: { cmd: string; args: string[] }[];
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'langapp-speech-'));
    calls = [];
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const make = (output = whisperJson('Buenos días', [0.9])) =>
    createWhisperRecogniser({
      binPath: '/opt/whisper-cli',
      modelPath: () => '/models/ggml-small.bin',
      tmpDir: join(dir, 'tmp'),
      recordingsDir: join(dir, 'recordings'),
      run: async (cmd, args) => {
        calls.push({ cmd, args });
        const base = args[args.indexOf('-of') + 1]!;
        expect(existsSync(args[args.indexOf('-f') + 1]!)).toBe(true);
        writeFileSync(`${base}.json`, output);
      },
    });

  it('passes the course speech language and model to whisper-cli', async () => {
    const r = await make().transcribe({ wav: WAV, language: 'es', keep: false });
    expect(r).toEqual({ text: 'Buenos días', confidence: 0.9 });
    const { cmd, args } = calls[0]!;
    expect(cmd).toBe('/opt/whisper-cli');
    expect(args[args.indexOf('-l') + 1]).toBe('es');
    expect(args[args.indexOf('-m') + 1]).toBe('/models/ggml-small.bin');
    expect(args).toContain('-ojf');
  });

  it('deletes the temporary WAV and JSON after recognition', async () => {
    await make().transcribe({ wav: WAV, language: 'es', keep: false });
    expect(readdirSync(join(dir, 'tmp'))).toEqual([]);
    expect(existsSync(join(dir, 'recordings'))).toBe(false);
  });

  it('keeps the recording only when the learner chose to', async () => {
    await make().transcribe({ wav: WAV, language: 'es', keep: true });
    expect(readdirSync(join(dir, 'tmp'))).toEqual([]);
    const kept = readdirSync(join(dir, 'recordings'));
    expect(kept).toHaveLength(1);
    expect(kept[0]).toMatch(/\.wav$/);
  });

  it('deletes the temporary files when whisper-cli fails', async () => {
    const r = createWhisperRecogniser({
      binPath: '/opt/whisper-cli',
      modelPath: () => '/models/ggml-small.bin',
      tmpDir: join(dir, 'tmp'),
      recordingsDir: join(dir, 'recordings'),
      run: async () => {
        throw new Error('crashed');
      },
    });
    await expect(r.transcribe({ wav: WAV, language: 'es', keep: false })).rejects.toThrow();
    expect(readdirSync(join(dir, 'tmp'))).toEqual([]);
  });
});

describe('assessRecognition', () => {
  const exercise = { answers: ['Buenos días'], acceptAlso: ['Buen día'] };

  it('checks the recognised text in speaking mode (no accents or punctuation needed)', () => {
    const r = assessRecognition({ text: 'buenos dias', confidence: 0.9 }, exercise, 0);
    expect(r).toMatchObject({ kind: 'scored', tries: 1, check: { result: 'correct' } });
  });

  it('asks for another try when confidence is low or the text is empty', () => {
    expect(
      assessRecognition({ text: 'buenos', confidence: UNCERTAIN_BELOW - 0.01 }, exercise, 0),
    ).toEqual({ kind: 'uncertain', tries: 1, triesLeft: 2 });
    expect(assessRecognition({ text: '  ', confidence: 0.99 }, exercise, 1)).toEqual({
      kind: 'uncertain',
      tries: 2,
      triesLeft: 1,
    });
  });

  it('scores the 3rd uncertain try as incorrect', () => {
    const r = assessRecognition({ text: '', confidence: 0 }, exercise, 2);
    expect(r).toMatchObject({ kind: 'scored', tries: 3, check: { result: 'incorrect' } });
  });
});

describe('digits in recognised speech', () => {
  const manifest = resolve(import.meta.dirname, '../../../../content/nl-es/manifest.json');
  const { numberWords } = JSON.parse(readFileSync(manifest, 'utf8')) as { numberWords: string[][] };
  const result = (text: string, answer: string) => {
    const r = assessRecognition({ text, confidence: 0.9 }, { answers: [answer] }, 0, numberWords);
    return r.kind === 'scored' && r.check.result;
  };

  it('has the Spanish numbers 0–100', () => {
    expect(numberWords).toHaveLength(101);
    expect([0, 16, 22, 30, 47, 100].map((n) => numberWords[n]![0])).toEqual([
      'cero',
      'dieciséis',
      'veintidós',
      'treinta',
      'cuarenta y siete',
      'cien',
    ]);
    expect(numberWords[31]).toEqual(['treinta y uno', 'treinta y una', 'treinta y un']);
  });

  // What whisper (small) wrote for the model audio of these exercises.
  it.each([
    ['Tengo 30 años.', 'Tengo treinta años.'],
    ['33.', 'treinta y tres'],
    ['Son las 6 menos cuarto.', 'Son las seis menos cuarto.'],
    ['Me acuesto a las 11.', 'Me acuesto a las once.'],
    ['La clase termina a la 1.', 'La clase termina a la una.'],
  ])('%s is correct for "%s"', (text, answer) => expect(result(text, answer)).toBe('correct'));

  it('another number is still incorrect', () => {
    expect(result('Tengo 40 años.', 'Tengo treinta años.')).toBe('incorrect');
    expect(result('Son las 100.', 'Son las seis.')).toBe('incorrect');
  });

  it('leaves text without known numbers alone', () => {
    expect(readNumbers('Hola', numberWords)).toEqual([]);
    expect(readNumbers('En 1987', numberWords)).toEqual([]);
    expect(readNumbers('Tengo 30 años', [])).toEqual([]);
  });
});

describe('createFakeRecogniser', () => {
  it('returns the hint for a real recording and nothing for a very short one', async () => {
    const fake = createFakeRecogniser();
    expect(await fake.transcribe({ wav: WAV, language: 'es', keep: false, hint: 'Hola' })).toEqual({
      text: 'Hola',
      confidence: 0.9,
    });
    expect(
      await fake.transcribe({
        wav: WAV.subarray(0, 100),
        language: 'es',
        keep: false,
        hint: 'Hola',
      }),
    ).toEqual({ text: '', confidence: 0 });
  });
});
