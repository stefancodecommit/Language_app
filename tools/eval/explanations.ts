/**
 * Explanation evaluation (T096; SC-003, SC-004, research R4). Runs the real local model on 50 real
 * Spanish mistakes and writes:
 *   - a review sheet (Markdown) for a human to tick "mistake named correctly" and
 *     "understandable for a Dutch speaker" (SC-004: at least 90% must pass), and
 *   - timings (JSON) for time to first text and total time (SC-003: 95% within 10 s).
 *
 * Usage: npm run eval:explanations [-- --model <path to .gguf>] [--out <dir>] [--fake]
 * Without --model it uses the model the app downloaded into its data folder.
 * Everything runs on this computer; no network is used.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Skill } from '@langapp/shared';
import { checkAnswer } from '../../apps/server/src/services/checker/index.js';
import { buildExplanationPrompt } from '../../apps/server/src/services/explain/prompt.js';
import { createFakeExplainer } from '../../apps/server/src/services/explain/fake.js';
import { createLlamaExplainer } from '../../apps/server/src/services/explain/llama.js';
import type { Explainer } from '../../apps/server/src/services/explain/types.js';

const here = fileURLToPath(new URL('.', import.meta.url));

export type Mistake = {
  id: string;
  skill: Skill;
  instruction: string;
  prompt: { text?: string; passage?: string };
  expected: string;
  acceptAlso: string[];
  response: string;
  /** What a reviewer should see named in the explanation. */
  expectedMistake: string;
  grammarTags: string[];
};
export type Fixtures = { courseName: string; mistakes: Mistake[] };

export function loadFixtures(path = join(here, 'fixtures/explanations.json')): Fixtures {
  return JSON.parse(readFileSync(path, 'utf8')) as Fixtures;
}

/** Nearest-rank percentile. */
export function percentile(values: number[], p: number): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)]!;
}

type Result = {
  id: string;
  firstTokenMs: number;
  totalMs: number;
  words: number;
  text: string;
  error?: string;
};

export async function runEval(opts: {
  fixtures: Fixtures;
  explainer: Explainer;
  outDir: string;
  now?: Date;
  log?: (line: string) => void;
}) {
  const log = opts.log ?? (() => undefined);
  const results: Result[] = [];
  for (const m of opts.fixtures.mistakes) {
    const check = checkAnswer(m.response, [m.expected], {
      acceptAlso: m.acceptAlso,
      mode: m.skill === 'speaking' ? 'speech' : 'text',
    });
    const words = check.closest.split(' ');
    const prompt = buildExplanationPrompt({
      courseName: opts.fixtures.courseName,
      skill: m.skill,
      instruction: m.instruction,
      prompt: m.prompt,
      expected: m.expected,
      alsoAcceptable: m.acceptAlso,
      response: m.response,
      result: check.result === 'almost' ? 'almost' : 'incorrect',
      diff: {
        category: check.diff.category,
        words: check.diff.positions.map((i) => words[i]).filter((w): w is string => !!w),
      },
      grammarTags: m.grammarTags,
    });
    const started = performance.now();
    let firstTokenMs = -1;
    try {
      const text = await opts.explainer.explain(prompt, () => {
        if (firstTokenMs < 0) firstTokenMs = performance.now() - started;
      });
      const totalMs = performance.now() - started;
      results.push({
        id: m.id,
        firstTokenMs: Math.round(Math.max(0, firstTokenMs)),
        totalMs: Math.round(totalMs),
        words: text.split(/\s+/).filter(Boolean).length,
        text,
      });
      log(`${m.id}  ${Math.round(totalMs)} ms`);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      results.push({ id: m.id, firstTokenMs: -1, totalMs: -1, words: 0, text: '', error: message });
      log(`${m.id}  FAILED: ${message}`);
    }
  }

  const ok = results.filter((r) => !r.error);
  const summary = {
    model: opts.explainer.modelId,
    count: results.length,
    failed: results.length - ok.length,
    p95FirstTokenMs: percentile(
      ok.map((r) => r.firstTokenMs),
      95,
    ),
    p95TotalMs: percentile(
      ok.map((r) => r.totalMs),
      95,
    ),
    withinTenSeconds: ok.filter((r) => r.totalMs <= 10_000).length,
    maxWords: Math.max(0, ...ok.map((r) => r.words)),
  };

  const date = (opts.now ?? new Date()).toISOString().slice(0, 10);
  mkdirSync(opts.outDir, { recursive: true });
  writeFileSync(
    join(opts.outDir, `explanations-${date}.json`),
    `${JSON.stringify({ summary, results }, null, 2)}\n`,
  );

  const byId = new Map(opts.fixtures.mistakes.map((m) => [m.id, m]));
  const sheet = [
    `# Beoordeling uitleg bij fouten — ${date}`,
    '',
    `Model: \`${summary.model}\`. Vink per uitleg beide vakjes aan als het klopt.`,
    `SC-004: minstens 45 van de ${summary.count} (90%) moeten beide vakjes hebben.`,
    '',
    `SC-003: ${summary.withinTenSeconds} van ${ok.length} binnen 10 s; p95 totaal ${summary.p95TotalMs} ms, ` +
      `p95 eerste tekst ${summary.p95FirstTokenMs} ms; mislukt: ${summary.failed}; langste uitleg: ${summary.maxWords} woorden.`,
    '',
    ...results.flatMap((r) => {
      const m = byId.get(r.id)!;
      return [
        `### ${r.id} — ${m.prompt.text ?? m.instruction}`,
        '',
        `- Juiste antwoord: ${m.expected}`,
        `- Antwoord leerling: ${m.response}`,
        `- Verwachte fout: ${m.expectedMistake}`,
        `- Tijd: ${r.totalMs} ms (eerste tekst na ${r.firstTokenMs} ms), ${r.words} woorden`,
        '',
        r.error ? `> MISLUKT: ${r.error}` : `> ${r.text.replace(/\n+/g, ' ')}`,
        '',
        '- [ ] Fout juist benoemd',
        '- [ ] Begrijpelijk voor een Nederlandstalige',
        '',
      ];
    }),
  ].join('\n');
  writeFileSync(join(opts.outDir, `explanations-${date}.md`), sheet);
  return summary;
}

/** The model the desktop app downloaded (Electron's userData folder for this app). */
function defaultModelPath(): string {
  const config = JSON.parse(
    readFileSync(join(here, '../../apps/server/src/config/models.json'), 'utf8'),
  ) as { models: { id: string; file: string; purpose: string; fallback?: boolean }[] };
  const model = config.models.find((m) => m.purpose === 'explanations' && !m.fallback)!;
  const dataDir =
    process.env.LANGAPP_DATA_DIR ??
    (process.platform === 'win32'
      ? join(process.env.APPDATA ?? join(homedir(), 'AppData', 'Roaming'), '@langapp', 'desktop')
      : process.platform === 'darwin'
        ? join(homedir(), 'Library', 'Application Support', '@langapp', 'desktop')
        : join(process.env.XDG_CONFIG_HOME ?? join(homedir(), '.config'), '@langapp', 'desktop'));
  return join(dataDir, 'models', model.file);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const arg = (name: string) => {
    const i = args.indexOf(name);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const fake = args.includes('--fake');
  const modelPath = arg('--model') ?? defaultModelPath();
  const outDir = resolve(arg('--out') ?? join(here, 'out'));
  if (!fake && !existsSync(modelPath)) {
    console.error(
      `Model not found: ${modelPath}\nDownload it on the app's setup screen first, or pass --model <path>.`,
    );
    process.exit(1);
  }
  const explainer = fake
    ? createFakeExplainer()
    : createLlamaExplainer({
        modelId: modelPath.split(/[\\/]/).pop()!,
        modelPath: () => modelPath,
      });
  const summary = await runEval({
    fixtures: loadFixtures(),
    explainer,
    outDir,
    log: (line) => console.log(line),
  });
  console.log(JSON.stringify(summary, null, 2));
  console.log(`Review sheet and timings written to ${outDir}`);
  process.exit(summary.failed ? 1 : 0);
}
