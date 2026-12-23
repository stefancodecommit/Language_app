/**
 * whisper.cpp recogniser (T063; research R5). Writes the upload to a temporary WAV in the app data
 * folder, runs `whisper-cli`, and deletes the temporary files right after — the recording is kept
 * only when the learner chose to (data-model.md LearnerProfile.keepRecordings, FR-010).
 */
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Recognition, SpeechRecogniser } from './index.js';

type RunFn = (cmd: string, args: string[]) => Promise<void>;

const defaultRun: RunFn = (cmd, args) =>
  new Promise((resolve, reject) => {
    execFile(cmd, args, { timeout: 60_000, windowsHide: true }, (err) =>
      err ? reject(err) : resolve(),
    );
  });

type WhisperJson = {
  transcription?: { text?: string; tokens?: { text?: string; p?: number }[] }[];
};

/** Text of all segments and the mean probability of the word tokens (not `[_…]` specials). */
export function parseWhisperJson(raw: string): Recognition {
  const data = JSON.parse(raw) as WhisperJson;
  const segments = data.transcription ?? [];
  const text = segments
    .map((s) => s.text ?? '')
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
  const ps = segments
    .flatMap((s) => s.tokens ?? [])
    .filter((t) => typeof t.p === 'number' && !/^\s*(\[_|<\|)/.test(t.text ?? ''))
    .map((t) => t.p!);
  const confidence = ps.length ? ps.reduce((a, b) => a + b, 0) / ps.length : 0;
  return { text, confidence: text ? Math.round(confidence * 1000) / 1000 : 0 };
}

export function createWhisperRecogniser(opts: {
  binPath: string;
  modelPath: () => string | undefined;
  tmpDir: string;
  recordingsDir: string;
  threads?: number;
  run?: RunFn;
}): SpeechRecogniser {
  const run = opts.run ?? defaultRun;
  return {
    async transcribe({ wav, language, keep }) {
      const model = opts.modelPath();
      if (!model) throw new Error('no speech model installed');
      mkdirSync(opts.tmpDir, { recursive: true });
      const base = join(opts.tmpDir, randomUUID());
      const wavPath = `${base}.wav`;
      writeFileSync(wavPath, wav);
      try {
        await run(opts.binPath, [
          '-m',
          model,
          '-f',
          wavPath,
          '-l',
          language,
          '-t',
          String(opts.threads ?? 4),
          '-ojf',
          '-of',
          base,
          '-np',
          '-nt',
        ]);
        return parseWhisperJson(readFileSync(`${base}.json`, 'utf8'));
      } finally {
        rmSync(`${base}.json`, { force: true });
        if (keep) {
          mkdirSync(opts.recordingsDir, { recursive: true });
          renameSync(
            wavPath,
            join(opts.recordingsDir, `${new Date().toISOString().replace(/[:.]/g, '-')}.wav`),
          );
        } else {
          rmSync(wavPath, { force: true });
        }
      }
    },
  };
}
