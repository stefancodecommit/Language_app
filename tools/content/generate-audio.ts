/**
 * npm run content:audio [contentDir] — creates the model audio for listening and speaking
 * exercises (research R9) with Piper TTS, offline, as Opus .ogg. Existing files are kept, so
 * real native-speaker recordings can replace generated ones without being overwritten.
 *
 * Needs `uv` (https://docs.astral.sh/uv/); Piper and its voice are fetched on first use.
 */
import { spawnSync, type SpawnSyncReturns } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateLevelFile, validateManifest } from '@langapp/shared';

export type AudioJob = { text: string; lang: string; out: string };

/** Piper voice per target language. */
export const VOICES: Record<string, string> = {
  es: 'es_ES-davefx-medium',
  pt: 'pt_PT-tugão-medium',
  fr: 'fr_FR-siwis-medium',
  hu: 'hu_HU-anna-medium',
};

const here = dirname(fileURLToPath(import.meta.url));

function readJson(path: string): unknown {
  return JSON.parse(readFileSync(path, 'utf8'));
}

/** Every exercise with prompt.audio whose file does not exist yet. */
export function planAudioJobs(contentDir: string): AudioJob[] {
  const jobs: AudioJob[] = [];
  const folders = readdirSync(contentDir).filter((f) =>
    existsSync(join(contentDir, f, 'manifest.json')),
  );
  for (const folder of folders.sort()) {
    const { manifest } = validateManifest(
      readJson(join(contentDir, folder, 'manifest.json')),
      `${folder}/manifest.json`,
    );
    if (!manifest) continue;
    for (const level of manifest.levels) {
      const path = join(contentDir, folder, `${level}.json`);
      if (!existsSync(path)) continue;
      const { level: file } = validateLevelFile(readJson(path), {
        file: `${folder}/${level}.json`,
        manifest,
      });
      for (const ex of file?.exercises ?? []) {
        if (!ex.prompt.audio || !ex.transcript) continue;
        const out = join(contentDir, folder, ex.prompt.audio);
        if (!existsSync(out)) jobs.push({ text: ex.transcript, lang: manifest.targetLang, out });
      }
    }
  }
  return jobs;
}

export async function generateAudio(
  contentDir: string,
  opts: { synthesize?: (jobs: AudioJob[]) => Promise<void>; log?: (s: string) => void } = {},
): Promise<{ generated: number; skipped: number }> {
  let total = 0;
  for (const folder of readdirSync(contentDir).filter((f) =>
    existsSync(join(contentDir, f, 'manifest.json')),
  )) {
    // Count all audio references, to report how many were kept.
    const manifest = validateManifest(
      readJson(join(contentDir, folder, 'manifest.json')),
      '',
    ).manifest;
    for (const level of manifest?.levels ?? []) {
      const path = join(contentDir, folder, `${level}.json`);
      if (!existsSync(path) || !manifest) continue;
      const { level: file } = validateLevelFile(readJson(path), {
        file: `${folder}/${level}.json`,
        manifest,
      });
      total += (file?.exercises ?? []).filter((e) => e.prompt.audio && e.transcript).length;
    }
  }
  const jobs = planAudioJobs(contentDir);
  if (jobs.length) {
    opts.log?.(`Generating ${jobs.length} audio file(s)…`);
    await (opts.synthesize ?? piperSynthesize)(jobs);
  }
  return { generated: jobs.length, skipped: total - jobs.length };
}

type Run = (
  cmd: string,
  args: string[],
  input: string,
) => Pick<SpawnSyncReturns<string>, 'status' | 'error' | 'stderr'>;

const defaultRun: Run = (cmd, args, input) =>
  spawnSync(cmd, args, { input, encoding: 'utf8', stdio: ['pipe', 'inherit', 'pipe'] });

/** Runs tools/content/tts_batch.py through `uv` with Piper, soundfile and scipy. */
export async function piperSynthesize(jobs: AudioJob[], opts: { run?: Run } = {}): Promise<void> {
  const byLang = new Map<string, AudioJob[]>();
  for (const job of jobs) {
    if (!VOICES[job.lang])
      throw new Error(
        `No Piper voice configured for "${job.lang}". Add one to VOICES in generate-audio.ts.`,
      );
    byLang.set(job.lang, [...(byLang.get(job.lang) ?? []), job]);
  }
  const run = opts.run ?? defaultRun;
  for (const [lang, list] of byLang) {
    for (const j of list) mkdirSync(dirname(j.out), { recursive: true });
    let result: ReturnType<Run>;
    try {
      result = run(
        'uv',
        [
          'run',
          '--no-project',
          '--quiet',
          '--with',
          'piper-tts',
          '--with',
          'soundfile',
          '--with',
          'scipy',
          'python',
          join(here, 'tts_batch.py'),
          '--voice',
          VOICES[lang]!,
        ],
        JSON.stringify(list.map(({ text, out }) => ({ text, out }))),
      );
    } catch (err) {
      result = { status: null, error: err as Error, stderr: '' };
    }
    if (result.error || result.status !== 0) {
      throw new Error(
        `Piper TTS could not be started or failed (${result.error?.message ?? `exit ${result.status}`}).\n` +
          `It runs through uv: install uv from https://docs.astral.sh/uv/ and try again.\n${result.stderr ?? ''}`,
      );
    }
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dir = resolve(process.argv[2] ?? join(here, '../../content'));
  generateAudio(dir, { log: console.log })
    .then((r) => console.log(`generated ${r.generated}, kept ${r.skipped}`))
    .catch((err: unknown) => {
      console.error(err instanceof Error ? err.message : err);
      process.exit(1);
    });
}
