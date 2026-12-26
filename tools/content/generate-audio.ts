/**
 * npm run content:audio [contentDir] — creates the model audio of a course with Piper TTS, offline,
 * as Opus .ogg: listening and speaking exercises (research R9) and, for chapters, words, example
 * sentences, grammar examples and texts, with a voice per speaker in dialogues (002 research C7).
 * Existing files are kept, so real native-speaker recordings can replace generated ones without
 * being overwritten. To make a file again, delete it first.
 *
 * Voices come from <course>/voices.json, or the default voice of the language below.
 * Needs `uv` (https://docs.astral.sh/uv/); Piper and its voices are fetched on first use.
 */
import { spawnSync, type SpawnSyncReturns } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import {
  validateChapterFile,
  validateLevelFile,
  validateManifest,
  type ChapterData,
  type Exercise,
} from '@langapp/shared';
import { courseFolders } from './courses.js';

/** A Piper voice; `speaker` for voices with more than one. */
export type Voice = { piper: string; speaker?: number | undefined };
export type AudioJob = {
  text: string;
  lang: string;
  out: string;
  /** The parts to read in turn, for courses with voices.json. */
  segments?: { text: string; voice: Voice }[];
};

/** Default Piper voice per target language, for courses without voices.json. */
export const VOICES: Record<string, string> = {
  es: 'es_ES-davefx-medium',
  pt: 'pt_PT-tugão-medium',
  fr: 'fr_FR-siwis-medium',
  hu: 'hu_HU-anna-medium',
};

/**
 * <course>/voices.json: the voices, their licences, which ones take turns in a dialogue, and
 * optionally the voice of single audio files (path in the course folder → voice).
 */
const VoicesFile = z.object({
  default: z.string(),
  dialogue: z.array(z.string()).min(1),
  files: z.record(z.string(), z.string()).default({}),
  voices: z.record(
    z.string(),
    z.object({ piper: z.string(), speaker: z.number().int().min(0).optional() }),
  ),
});
type VoicesFile = z.infer<typeof VoicesFile>;

const here = dirname(fileURLToPath(import.meta.url));

function readJson(path: string): unknown {
  return JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''));
}

/** Text to read for one audio file; `speaker` picks a voice in dialogues. */
type Reading = { audio: string; lines: { text: string; speaker?: string | undefined }[] };

const exerciseReadings = (exercises: Exercise[]): Reading[] =>
  exercises.flatMap((e) =>
    e.prompt.audio && e.transcript
      ? [{ audio: e.prompt.audio, lines: [{ text: e.transcript }] }]
      : [],
  );

function chapterReadings({ lesson, exercises }: ChapterData): Reading[] {
  return [
    ...lesson.vocabulary.flatMap((v) => [
      { audio: v.audio, lines: [{ text: v.term }] },
      { audio: v.example.audio, lines: [{ text: v.example.text }] },
    ]),
    ...lesson.grammar.blocks.flatMap((b) =>
      b.type === 'example' && b.audio ? [{ audio: b.audio, lines: [{ text: b.target }] }] : [],
    ),
    { audio: lesson.text.audio, lines: lesson.text.lines },
    ...exerciseReadings(exercises),
  ];
}

/** The voice of each speaker: named in the chapter, or the dialogue voices in turn. */
function speakerVoices(
  lines: Reading['lines'],
  named: Record<string, string>,
  file: VoicesFile,
): Map<string | undefined, string> {
  const voices = new Map<string | undefined, string>([[undefined, file.default]]);
  let turn = 0;
  for (const { speaker } of lines) {
    if (speaker === undefined || voices.has(speaker)) continue;
    voices.set(speaker, named[speaker] ?? file.dialogue[turn++ % file.dialogue.length]!);
  }
  return voices;
}

/** Every audio file that the content refers to, existing or not. */
function allAudio(contentDir: string, log?: (s: string) => void): AudioJob[] {
  const jobs = new Map<string, AudioJob>();
  for (const folder of courseFolders(contentDir)) {
    const base = join(contentDir, folder);
    const { manifest } = validateManifest(
      readJson(join(base, 'manifest.json')),
      `${folder}/manifest.json`,
    );
    if (!manifest) continue;
    const voicesPath = join(base, 'voices.json');
    const voices = existsSync(voicesPath) ? VoicesFile.parse(readJson(voicesPath)) : undefined;
    const voice = (name: string): Voice => {
      const v = voices!.voices[name];
      if (!v) throw new Error(`No voice "${name}" in ${folder}/voices.json.`);
      return v;
    };
    const add = (readings: Reading[], named: Record<string, string> = {}) => {
      for (const { audio, lines } of readings) {
        const out = join(base, audio);
        if (jobs.has(out)) continue;
        const job: AudioJob = {
          text: lines.map((l) => l.text).join(' '),
          lang: manifest.targetLang,
          out,
        };
        if (voices) {
          const own = voices.files[audio];
          const bySpeaker = speakerVoices(lines, named, voices);
          job.segments = lines.map((l) => ({
            text: l.text,
            voice: voice(own ?? bySpeaker.get(l.speaker)!),
          }));
        }
        jobs.set(out, job);
      }
    };

    for (const level of manifest.levels) {
      const levelPath = join(base, `${level}.json`);
      if (existsSync(levelPath)) {
        const { level: file } = validateLevelFile(readJson(levelPath), {
          file: `${folder}/${level}.json`,
          manifest,
        });
        add(exerciseReadings(file?.exercises ?? []));
      }
      const chapters = join(base, level);
      if (!existsSync(chapters)) continue;
      for (const name of readdirSync(chapters)
        .filter((n) => n.endsWith('.json'))
        .sort()) {
        const file = `${folder}/${level}/${name}`;
        const { chapter } = validateChapterFile(readJson(join(chapters, name)), {
          file,
          manifest,
          level,
        });
        if (chapter) add(chapterReadings(chapter), chapter.lesson.text.voices);
        else log?.(`skipped ${file}: it has errors (npm run content:validate)`);
      }
    }
  }
  return [...jobs.values()];
}

/** The audio files that do not exist yet. */
export function planAudioJobs(contentDir: string): AudioJob[] {
  return allAudio(contentDir).filter((j) => !existsSync(j.out));
}

export async function generateAudio(
  contentDir: string,
  opts: { synthesize?: (jobs: AudioJob[]) => Promise<void>; log?: (s: string) => void } = {},
): Promise<{ generated: number; skipped: number }> {
  const all = allAudio(contentDir, opts.log);
  const jobs = all.filter((j) => !existsSync(j.out));
  if (jobs.length) {
    opts.log?.(`Generating ${jobs.length} audio file(s)…`);
    await (opts.synthesize ?? piperSynthesize)(jobs);
  }
  return { generated: jobs.length, skipped: all.length - jobs.length };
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
  const batch = jobs.map((job) => {
    const segments = job.segments ?? [{ text: job.text, voice: defaultVoice(job.lang) }];
    return { out: job.out, segments: segments.map(({ text, voice }) => toSegment(text, voice)) };
  });
  for (const j of jobs) mkdirSync(dirname(j.out), { recursive: true });
  const packages = ['piper-tts', 'soundfile', 'scipy'].flatMap((p) => ['--with', p]);
  let result: ReturnType<Run>;
  try {
    result = (opts.run ?? defaultRun)(
      'uv',
      ['run', '--no-project', '--quiet', ...packages, 'python', join(here, 'tts_batch.py')],
      JSON.stringify(batch),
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

const toSegment = (text: string, { piper, speaker }: Voice) => ({
  text,
  voice: piper,
  ...(speaker === undefined ? {} : { speaker }),
});

function defaultVoice(lang: string): Voice {
  const piper = VOICES[lang];
  if (!piper)
    throw new Error(
      `No Piper voice configured for "${lang}". Add one to VOICES in generate-audio.ts.`,
    );
  return { piper };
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
