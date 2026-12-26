/**
 * Server entry point (T036). Started by the Electron main process as a utilityProcess with:
 *   LANGAPP_PORT, LANGAPP_TOKEN, LANGAPP_DB_URI, LANGAPP_DATA_DIR, LANGAPP_CONTENT_DIR, LANGAPP_WEB_DIR
 * Listens on 127.0.0.1 only (constitution I).
 */
import { appendFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { installLoopbackOnlyGuard } from './net-guard.js';
import { createApp } from './app.js';
import { connectDb } from './db.js';
import { apiRouters } from './routes/index.js';
import { modelsRouter } from './routes/models.js';
import { importContent } from './services/content/import.js';
import { createModelService, loadModelConfig, type ModelConfig } from './services/models/index.js';
import { refreshFeatures } from './services/system/features.js';
import { createSessionService } from './services/sessions/index.js';
import { createPlacementService } from './services/placement/index.js';
import { createExplanationService } from './services/explain/index.js';
import { createReviewService } from './services/review/index.js';
import { createChapterService } from './services/chapters/index.js';
import { createProgressService } from './services/progress/index.js';
import { createDataService } from './services/data/index.js';
import { createFakeExplainer } from './services/explain/fake.js';
import { createLlamaExplainer } from './services/explain/llama.js';
import { createFakeRecogniser } from './services/speech/fake.js';
import { createWhisperRecogniser } from './services/speech/whisper.js';

/** whisper-cli: LANGAPP_WHISPER_BIN from the desktop app, else bin/<platform>-<arch>/ in the repo. */
function whisperBinary(): string {
  if (process.env.LANGAPP_WHISPER_BIN) return process.env.LANGAPP_WHISPER_BIN;
  const exe = process.platform === 'win32' ? 'whisper-cli.exe' : 'whisper-cli';
  return join(process.cwd(), 'bin', `${process.platform}-${process.arch}`, exe);
}

function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is not set`);
  return v;
}

/** Tells the parent process we are ready (Electron utilityProcess), or logs it. */
function announce(message: Record<string, unknown>): void {
  const parentPort = (process as unknown as { parentPort?: { postMessage: (m: unknown) => void } })
    .parentPort;
  if (parentPort) parentPort.postMessage(message);
  else console.log(JSON.stringify(message));
}

export async function main(): Promise<void> {
  const port = Number(requireEnv('LANGAPP_PORT'));
  const token = requireEnv('LANGAPP_TOKEN');
  const dataDir = requireEnv('LANGAPP_DATA_DIR');
  const contentDir = requireEnv('LANGAPP_CONTENT_DIR');
  const webDir = process.env.LANGAPP_WEB_DIR;
  // Offline end-to-end runs: refuse and log every connection that leaves this computer.
  if (process.env.LANGAPP_E2E_BLOCK_NETWORK === '1') {
    const log = join(dataDir, 'blocked-connections.log');
    installLoopbackOnlyGuard((host) =>
      appendFileSync(log, `${new Date().toISOString()} ${host}\n`),
    );
  }
  const fakeSpeech = process.env.LANGAPP_FAKE_SPEECH === '1';
  const fakeLlm = process.env.LANGAPP_FAKE_LLM === '1';
  // End-to-end runs can simulate later days (spaced repetition, V9).
  const clockOffset = Number(process.env.LANGAPP_CLOCK_OFFSET_MS ?? 0) || 0;
  const now = () => new Date(Date.now() + clockOffset);
  if (token.length < 32) throw new Error('LANGAPP_TOKEN is too short');

  await connectDb(requireEnv('LANGAPP_DB_URI'), {
    credentialsFile: process.env.LANGAPP_DB_CREDENTIALS,
  });
  const importStart = performance.now();
  const result = await importContent(contentDir);
  // Read by tools/eval/perf.ts.
  console.log(`content import: ${Math.round(performance.now() - importStart)} ms`);
  for (const c of result.courses.filter((c) => c.status === 'rejected')) {
    console.error(`content rejected: ${c.courseId}\n  ${c.issues.map((i) => i.text).join('\n  ')}`);
  }

  const models = createModelService({
    modelsDir: join(dataDir, 'models'),
    // End-to-end runs (first-run test) download small fake models from a local server.
    config: process.env.LANGAPP_MODELS_CONFIG
      ? (
          JSON.parse(readFileSync(process.env.LANGAPP_MODELS_CONFIG, 'utf8')) as {
            models: ModelConfig[];
          }
        ).models
      : loadModelConfig(),
    onChange: () =>
      void refreshFeatures(models, fakeLlm ? Infinity : undefined, {
        speech: fakeSpeech,
        explanations: fakeLlm,
      }),
  });
  await refreshFeatures(models, fakeLlm ? Infinity : undefined, {
    speech: fakeSpeech,
    explanations: fakeLlm,
  });

  // LANGAPP_FAKE_SPEECH=1: deterministic recogniser for end-to-end tests (no model needed).
  const recogniser = fakeSpeech
    ? createFakeRecogniser()
    : createWhisperRecogniser({
        binPath: whisperBinary(),
        modelPath: () => {
          const model = models.readyFor('speech');
          return model ? models.pathOf(model.id) : undefined;
        },
        tmpDir: join(dataDir, 'tmp'),
        recordingsDir: join(dataDir, 'recordings'),
      });

  // LANGAPP_FAKE_LLM=1: deterministic explainer for end-to-end tests (no 2.5 GB model needed).
  const llama = createLlamaExplainer({
    modelId: 'qwen3-4b-instruct-q4km',
    modelPath: () => {
      const model = models.readyFor('explanations');
      return model ? models.pathOf(model.id) : undefined;
    },
  });
  const fake = createFakeExplainer({ delayMs: 20 });
  const explainer = () => (fakeLlm ? fake : models.readyFor('explanations') ? llama : null);

  const review = createReviewService({ now });
  const sessions = createSessionService({ recogniser, review, now });

  const app = createApp({
    token,
    port,
    contentDir,
    ...(webDir ? { webDir } : {}),
    routers: apiRouters({
      getModels: async () => models.list(),
      sessions,
      chapters: createChapterService({ sessions, review, now }),
      placement: createPlacementService({ recogniser }),
      explanations: createExplanationService({ explainer, review }),
      progress: createProgressService({ now }),
      data: createDataService({
        recordingsDir: join(dataDir, 'recordings'),
        tmpDir: join(dataDir, 'tmp'),
        now,
        afterDelete: () =>
          refreshFeatures(models, fakeLlm ? Infinity : undefined, {
            speech: fakeSpeech,
            explanations: fakeLlm,
          }),
      }),
      extraRouters: [modelsRouter(models)],
    }),
  });

  await new Promise<void>((resolve, reject) => {
    const server = app.listen(port, '127.0.0.1', () => resolve());
    server.on('error', reject);
  });
  announce({ type: 'ready', port });
}

main().catch((err: unknown) => {
  console.error(err);
  announce({ type: 'fatal', message: err instanceof Error ? err.message : String(err) });
  process.exit(1);
});
