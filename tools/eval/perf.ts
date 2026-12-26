/**
 * Performance measurement (T122; plan "Performance Goals", SC-003). Launches the built app on a
 * fresh data folder and measures:
 *   - startup: launch until the first screen is shown (goal < 10 s),
 *   - content import on the first start (part of startup) and when nothing changed,
 *   - chapters (002 SC-006): opening each part and starting the exercises (goal < 2 s),
 *   - answer feedback: time per answer request (goal p95 < 2 s),
 *   - explanation: first text and completion (goal p95 < 2 s / < 10 s) — needs the real model,
 *   - speech recognition of a 5 s answer (goal < 3 s) — needs the real speech model.
 * Usage: npm run build && npm run eval:perf [-- --models <folder with downloaded models>]
 * Prints JSON; record the numbers in specs/001-multilingual-learning-core/perf-results.md
 * and specs/002-course-chapters/perf-results.md.
 */
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { cpus, totalmem, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron as electron, type ElectronApplication, type Page } from '@playwright/test';

const here = fileURLToPath(new URL('.', import.meta.url));
const root = resolve(here, '../..');

export function p95(values: number[]): number {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  return Math.round(s[Math.min(s.length - 1, Math.ceil(0.95 * s.length) - 1)]!);
}

type InPage = { langapp: { apiBase: string; token: string } };

/** The import time that the server logs while the app starts. */
function importTime(app: ElectronApplication): Promise<number> {
  return new Promise((done) => {
    let text = '';
    app.process().stdout!.on('data', (d: Buffer) => {
      text += d.toString();
      const m = /content import: (\d+) ms/.exec(text);
      if (m) done(Number(m[1]));
    });
  });
}

/** Opens every chapter as a learner does; milliseconds from click until the content shows. */
async function measureChapters(page: Page) {
  const origin = new URL(page.url()).origin;
  const times = {
    grammar: [] as number[],
    vocabulary: [] as number[],
    text: [] as number[],
    exercises: [] as number[],
  };
  const timed = async (into: number[], action: () => Promise<unknown>, shown: string) => {
    const start = performance.now();
    await action();
    await page.locator(shown).first().waitFor();
    into.push(performance.now() - start);
  };
  const links = page.locator('.chapter-list a');
  // The first start shows the setup screen until it is finished or skipped.
  await page.getByRole('button', { name: 'Nu overslaan' }).click();
  await page.getByRole('link', { name: 'Cursusoverzicht' }).click();
  await links.first().waitFor();
  const count = await links.count();
  for (let i = 0; i < count; i++) {
    await page.goto(`${origin}/courses/nl-es`);
    await links.nth(i).waitFor();
    const tab = (name: string) => page.getByRole('tab', { name }).click();
    await timed(times.grammar, () => links.nth(i).click(), '.lesson-blocks');
    await timed(times.vocabulary, () => tab('Woorden'), '.vocabulary li');
    await timed(times.text, () => tab('Tekst'), 'button[aria-label="Tekst afspelen"]');
    await tab('Oefenen');
    const start = page.getByRole('button', { name: 'Start oefenen' });
    await timed(times.exercises, () => start.click(), '.exercise-card');
  }
  return Object.fromEntries(
    Object.entries(times).map(([part, t]) => [
      part,
      { samples: t.length, p95Ms: p95(t), maxMs: Math.round(Math.max(...t)) },
    ]),
  );
}

async function main() {
  const args = process.argv.slice(2);
  const modelsArg = args.includes('--models') ? args[args.indexOf('--models') + 1] : undefined;
  const dataDir = mkdtempSync(join(tmpdir(), 'langapp-perf-'));
  if (modelsArg) {
    mkdirSync(join(dataDir, 'models'), { recursive: true });
    cpSync(modelsArg, join(dataDir, 'models'), { recursive: true });
  }

  const t0 = performance.now();
  const launch = () =>
    electron.launch({
      args: [join(root, 'apps/desktop')],
      env: {
        ...process.env,
        LANGAPP_DATA_DIR: dataDir,
        LANGAPP_TEST_WINDOW: '1',
        LANGAPP_INCLUDE_CONCEPT: '1',
      },
    });
  const app = await launch();
  const firstImport = importTime(app);
  const page = await app.firstWindow();
  await page.getByRole('heading', { level: 1 }).waitFor({ timeout: 60_000 });
  const startupMs = Math.round(performance.now() - t0);
  // tsx wraps named functions with a `__name` helper; the page needs a stand-in for it.
  await page.evaluate('window.__name = (f) => f');

  // Answer feedback: four sessions of answers through the API, as the UI sends them.
  const feedbackMs = await page.evaluate(async () => {
    const w = window as unknown as InPage;
    const call = (method: string, path: string, body?: unknown) =>
      fetch(`${w.langapp.apiBase}${path}`, {
        method,
        headers: { Authorization: `Bearer ${w.langapp.token}`, 'Content-Type': 'application/json' },
        ...(body ? { body: JSON.stringify(body) } : {}),
      }).then((r) => r.json());
    const times: number[] = [];
    for (let s = 0; s < 4; s++) {
      const session = (await call('POST', '/courses/nl-es/sessions', { level: 'A1' })) as {
        sessionId: string;
        exercises: { id: string; type: string }[];
      };
      for (const ex of session.exercises) {
        const start = performance.now();
        if (ex.type === 'speak') {
          await call('POST', `/sessions/${session.sessionId}/skip`, {
            exerciseId: ex.id,
            reason: 'no-microphone',
          });
        } else {
          await call('POST', `/sessions/${session.sessionId}/answers`, {
            exerciseId: ex.id,
            response: 'no lo sé',
          });
        }
        times.push(performance.now() - start);
      }
      await call('POST', `/sessions/${session.sessionId}/complete`);
    }
    return times;
  });

  // Explanations, if the real model is installed.
  const features = (await page.evaluate(async () => {
    const w = window as unknown as InPage;
    const r = await fetch(`${w.langapp.apiBase}/profile`, {
      headers: { Authorization: `Bearer ${w.langapp.token}` },
    });
    return ((await r.json()) as { features: { explanations: string; speech: string } }).features;
  })) as { explanations: string; speech: string };

  let explanation: { firstTextMs: number[]; totalMs: number[] } | null = null;
  if (features.explanations === 'on') {
    explanation = await page.evaluate(async () => {
      const w = window as unknown as InPage;
      const headers = {
        Authorization: `Bearer ${w.langapp.token}`,
        'Content-Type': 'application/json',
      };
      const session = (await fetch(`${w.langapp.apiBase}/courses/nl-es/sessions`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ level: 'A1' }),
      }).then((r) => r.json())) as { sessionId: string; attempts: unknown[] };
      // The previous loop completed its sessions; this one has no attempts yet: answer 5 wrong.
      const view = (await fetch(`${w.langapp.apiBase}/sessions/${session.sessionId}`, {
        headers,
      }).then((r) => r.json())) as { exercises: { id: string; type: string }[] };
      const typed = view.exercises
        .filter((e) => e.type !== 'speak' && e.type !== 'multiple-choice')
        .slice(0, 5);
      const firstTextMs: number[] = [];
      const totalMs: number[] = [];
      let index = 0;
      for (const ex of view.exercises) {
        if (!typed.includes(ex)) {
          index++;
          continue;
        }
        await fetch(`${w.langapp.apiBase}/sessions/${session.sessionId}/answers`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ exerciseId: ex.id, response: 'yo es estudiante' }),
        });
        const start = performance.now();
        const res = await fetch(
          `${w.langapp.apiBase}/sessions/${session.sessionId}/attempts/${index}/explanation`,
          {
            method: 'POST',
            headers,
          },
        );
        const reader = res.body!.getReader();
        let first = 0;
        for (;;) {
          const { done } = await reader.read();
          if (!first) first = performance.now() - start;
          if (done) break;
        }
        firstTextMs.push(first);
        totalMs.push(performance.now() - start);
        index++;
      }
      return { firstTextMs, totalMs };
    });
  }
  const chapters = await measureChapters(page);
  await app.close();

  // A second start, with the same content.
  const again = await launch();
  const unchangedMs = await importTime(again);
  await (await again.firstWindow()).getByRole('heading', { level: 1 }).waitFor();
  await again.close();
  rmSync(dataDir, { recursive: true, force: true });

  // Speech recognition of a 5 s answer, if the real speech model was given.
  let speechMs: number | null = null;
  const speechModel = modelsArg ? join(modelsArg, 'ggml-small.bin') : '';
  const whisper = join(root, 'bin', `${process.platform}-${process.arch}`, 'whisper-cli');
  if (speechModel && existsSync(speechModel) && existsSync(whisper)) {
    const { createWhisperRecogniser } =
      await import('../../apps/server/src/services/speech/whisper.js');
    const { encodeWav } = await import('../../apps/web/src/lib/wav.js');
    const samples = new Float32Array(16_000 * 5).map(
      (_, i) => 0.1 * Math.sin((2 * Math.PI * 220 * i) / 16_000),
    );
    const rec = createWhisperRecogniser({
      binPath: whisper,
      modelPath: () => speechModel,
      tmpDir: join(tmpdir(), 'langapp-perf-speech'),
      recordingsDir: join(tmpdir(), 'langapp-perf-speech-kept'),
    });
    const start = performance.now();
    await rec.transcribe({ wav: Buffer.from(encodeWav(samples)), language: 'es', keep: false });
    speechMs = Math.round(performance.now() - start);
  }

  const result = {
    machine: {
      cpu: cpus()[0]?.model,
      cores: cpus().length,
      memoryGb: Math.round(totalmem() / 1024 ** 3),
    },
    startupMs,
    contentImport: { firstStartMs: await firstImport, unchangedMs },
    chapters,
    feedback: {
      samples: feedbackMs.length,
      p95Ms: p95(feedbackMs),
      maxMs: Math.round(Math.max(...feedbackMs)),
    },
    explanation: explanation
      ? {
          samples: explanation.totalMs.length,
          p95FirstTextMs: p95(explanation.firstTextMs),
          p95TotalMs: p95(explanation.totalMs),
        }
      : 'not measured: explanation model not installed (pass --models)',
    speechMs: speechMs ?? 'not measured: speech model not given (pass --models)',
  };
  console.log(JSON.stringify(result, null, 2));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
