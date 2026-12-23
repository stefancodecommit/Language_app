/**
 * Server entry point (T036). Started by the Electron main process as a utilityProcess with:
 *   LANGAPP_PORT, LANGAPP_TOKEN, LANGAPP_DB_URI, LANGAPP_DATA_DIR, LANGAPP_CONTENT_DIR, LANGAPP_WEB_DIR
 * Listens on 127.0.0.1 only (constitution I).
 */
import { join } from 'node:path';
import { createApp } from './app.js';
import { connectDb } from './db.js';
import { apiRouters } from './routes/index.js';
import { modelsRouter } from './routes/models.js';
import { importContent } from './services/content/import.js';
import { createModelService, loadModelConfig } from './services/models/index.js';
import { refreshFeatures } from './services/system/features.js';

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
  if (token.length < 32) throw new Error('LANGAPP_TOKEN is too short');

  await connectDb(requireEnv('LANGAPP_DB_URI'));
  const result = await importContent(contentDir);
  for (const c of result.courses.filter((c) => c.status === 'rejected')) {
    console.error(`content rejected: ${c.courseId}\n  ${c.issues.map((i) => i.text).join('\n  ')}`);
  }

  const models = createModelService({
    modelsDir: join(dataDir, 'models'),
    config: loadModelConfig(),
    onChange: () => void refreshFeatures(models),
  });
  await refreshFeatures(models);

  const app = createApp({
    token,
    port,
    ...(webDir ? { webDir } : {}),
    routers: apiRouters({
      getModels: async () => models.list(),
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
