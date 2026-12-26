/**
 * Speech recognition evaluation (T120; SC-008, research R5). Runs the real whisper.cpp recogniser
 * on the labelled recordings in tools/eval/fixtures/speech/ and reports, for a range of
 * uncertainty thresholds:
 *   - the share of correctly spoken answers marked correct (SC-008: at least 90%),
 *   - the share of recordings the app would ask to repeat,
 *   - the share of wrongly spoken answers that would be accepted.
 *
 * Usage: npm run eval:speech [-- --model <ggml model>] [--whisper <whisper-cli>] [--out <dir>]
 * Everything runs on this computer.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkAnswer } from '../../apps/server/src/services/checker/index.js';
import type { Recognition, SpeechRecogniser } from '../../apps/server/src/services/speech/index.js';
import { UNCERTAIN_BELOW } from '../../apps/server/src/services/speech/index.js';
import { createWhisperRecogniser } from '../../apps/server/src/services/speech/whisper.js';

const here = fileURLToPath(new URL('.', import.meta.url));

export const THRESHOLDS = [0.2, 0.25, 0.3, 0.35, 0.4, 0.45, 0.5, 0.55, 0.6, 0.65, 0.7];

type Recording = { file: string; exerciseId: string; spokenCorrectly: boolean; speaker: string };
type Exercise = { id: string; answers: string[]; acceptAlso?: string[] };

function loadExercises(contentDir: string): Map<string, Exercise> {
  const map = new Map<string, Exercise>();
  for (const course of readdirSync(contentDir)) {
    const dir = join(contentDir, course);
    if (!existsSync(join(dir, 'manifest.json'))) continue;
    // Level files (A2.json) and chapters (A1/01-kennismaken.json).
    for (const f of readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((x) =>
      /^[A-C][12](\.json|[\\/][^\\/]+\.json)$/.test(x),
    )) {
      const file = JSON.parse(readFileSync(join(dir, f), 'utf8')) as { exercises: Exercise[] };
      for (const e of file.exercises) map.set(e.id, e);
    }
  }
  return map;
}

const pct = (n: number, of: number) => (of ? Math.round((100 * n) / of) : 0);

export async function runSpeechEval(opts: {
  fixturesDir: string;
  contentDir: string;
  recogniser: SpeechRecogniser;
  outDir: string;
  now?: Date;
  /** Called before each recording (tests use it to pick the fake result). */
  onFile?: (file: string) => void;
  log?: (line: string) => void;
}) {
  const manifestPath = join(opts.fixturesDir, 'manifest.json');
  if (!existsSync(manifestPath)) {
    throw new Error(
      `No recordings yet: ${manifestPath} is missing. See the README in that folder.`,
    );
  }
  const { recordings } = JSON.parse(readFileSync(manifestPath, 'utf8')) as {
    recordings: Recording[];
  };
  const exercises = loadExercises(opts.contentDir);

  const heard: (Recording & Recognition & { answers: string[]; acceptAlso: string[] })[] = [];
  for (const r of recordings) {
    const e = exercises.get(r.exerciseId);
    if (!e) throw new Error(`${r.file}: unknown exercise ${r.exerciseId}`);
    opts.onFile?.(r.file);
    const rec = await opts.recogniser.transcribe({
      wav: readFileSync(join(opts.fixturesDir, r.file)),
      language: r.exerciseId.split('.')[0]!.split('-')[1]!,
      keep: false,
    });
    heard.push({ ...r, ...rec, answers: e.answers, acceptAlso: e.acceptAlso ?? [] });
    opts.log?.(`${r.file}  "${rec.text}"  p=${rec.confidence}`);
  }

  const correct = heard.filter((h) => h.spokenCorrectly);
  const wrong = heard.filter((h) => !h.spokenCorrectly);
  const judge = (h: (typeof heard)[number], threshold: number) => {
    if (!h.text.trim() || h.confidence < threshold) return 'retry' as const;
    return checkAnswer(h.text, h.answers, { acceptAlso: h.acceptAlso, mode: 'speech' }).result;
  };
  const thresholds = THRESHOLDS.map((threshold) => ({
    threshold,
    correctMarkedCorrect: pct(
      correct.filter((h) => judge(h, threshold) === 'correct').length,
      correct.length,
    ),
    askedToRetry: pct(heard.filter((h) => judge(h, threshold) === 'retry').length, heard.length),
    wrongAccepted: pct(wrong.filter((h) => judge(h, threshold) === 'correct').length, wrong.length),
  }));
  // The most cautious threshold that still meets SC-008.
  const meeting = thresholds.filter((t) => t.correctMarkedCorrect >= 90);
  const recommended = meeting.length ? meeting[meeting.length - 1]!.threshold : null;
  const summary = { count: heard.length, current: UNCERTAIN_BELOW, recommended, thresholds };

  const date = (opts.now ?? new Date()).toISOString().slice(0, 10);
  mkdirSync(opts.outDir, { recursive: true });
  writeFileSync(
    join(opts.outDir, `speech-${date}.json`),
    `${JSON.stringify({ summary, recordings: heard }, null, 2)}\n`,
  );
  writeFileSync(
    join(opts.outDir, `speech-${date}.md`),
    [
      `# Speech recognition evaluation — ${date}`,
      '',
      `${heard.length} recordings (${correct.length} spoken correctly, ${wrong.length} wrongly), ` +
        `${new Set(heard.map((h) => h.speaker)).size} speakers. SC-008: at least 90% of correctly ` +
        `spoken answers marked correct.`,
      '',
      `Current threshold: ${UNCERTAIN_BELOW}. Recommended: ${recommended ?? 'none meets SC-008'}.`,
      '',
      '| Threshold | Correct marked correct | Asked to repeat | Wrong accepted |',
      '|---|---|---|---|',
      ...thresholds.map(
        (t) =>
          `| ${t.threshold} | ${t.correctMarkedCorrect}% | ${t.askedToRetry}% | ${t.wrongAccepted}% |`,
      ),
      '',
      '## Recordings',
      '',
      ...heard.map(
        (h) =>
          `- ${h.file} (${h.speaker}, ${h.spokenCorrectly ? 'correct' : 'wrong'}): "${h.text}" p=${h.confidence} — expected "${h.answers[0]}"`,
      ),
      '',
    ].join('\n'),
  );
  return summary;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const arg = (name: string) => {
    const i = args.indexOf(name);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const dataDir =
    process.env.LANGAPP_DATA_DIR ??
    join(process.env.XDG_CONFIG_HOME ?? join(homedir(), '.config'), '@langapp', 'desktop');
  const model = arg('--model') ?? join(dataDir, 'models', 'ggml-small.bin');
  const whisper =
    arg('--whisper') ??
    join(
      here,
      '../../bin',
      `${process.platform}-${process.arch}`,
      process.platform === 'win32' ? 'whisper-cli.exe' : 'whisper-cli',
    );
  for (const [what, path] of [
    ['Speech model', model],
    ['whisper-cli', whisper],
  ] as const) {
    if (!existsSync(path)) {
      console.error(`${what} not found: ${path}`);
      process.exit(1);
    }
  }
  const summary = await runSpeechEval({
    fixturesDir: join(here, 'fixtures/speech'),
    contentDir: join(here, '../../content'),
    recogniser: createWhisperRecogniser({
      binPath: whisper,
      modelPath: () => model,
      tmpDir: join(tmpdir(), 'langapp-speech-eval'),
      recordingsDir: join(tmpdir(), 'langapp-speech-eval-kept'),
    }),
    outDir: resolve(arg('--out') ?? join(here, 'out')),
    log: (l) => console.log(l),
  });
  console.log(JSON.stringify({ ...summary, thresholds: undefined }, null, 2));
  process.exit(summary.recommended === null ? 1 : 0);
}
