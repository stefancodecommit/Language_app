/**
 * Model setup (research R12): the one-time, opt-in download of the local AI and speech models.
 *
 * This is the only code that makes network requests. Each download is a plain GET of a fixed URL
 * from config/models.json — no body, no headers, nothing about the learner (constitution I).
 * Files are verified against their SHA-256 before use; a marker file records the verified hash so
 * a 2.5 GB model is not re-hashed on every start.
 */
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  createReadStream,
  createWriteStream,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ModelStatus } from '@langapp/shared';
import { AppError, invalid, notFound } from '../../errors.js';
import modelsJson from '../../config/models.json' with { type: 'json' };

export type ModelConfig = {
  id: string;
  purpose: 'explanations' | 'speech';
  file: string;
  url: string;
  sizeBytes: number;
  sha256: string;
  /** Smaller model used only when the main one is not installed. */
  fallback?: boolean;
};

type Runtime = {
  state: 'downloading' | 'invalid';
  progress?: number;
  error?: string;
  promise?: Promise<void>;
};

async function sha256Of(path: string): Promise<string> {
  const hash = createHash('sha256');
  await pipeline(createReadStream(path), hash);
  return hash.digest('hex');
}

export type ModelService = ReturnType<typeof createModelService>;

export function createModelService(opts: {
  modelsDir: string;
  config: ModelConfig[];
  fetchImpl?: typeof fetch;
  onChange?: () => void;
}) {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const runtime = new Map<string, Runtime>();

  const find = (id: string): ModelConfig => {
    const m = opts.config.find((c) => c.id === id);
    if (!m) throw notFound('Dit model bestaat niet.');
    return m;
  };
  const filePath = (m: ModelConfig) => join(opts.modelsDir, m.file);
  const markerPath = (m: ModelConfig) => join(opts.modelsDir, `.${m.file}.sha256`);

  const isReady = (m: ModelConfig): boolean =>
    existsSync(filePath(m)) &&
    existsSync(markerPath(m)) &&
    readFileSync(markerPath(m), 'utf8').trim() === m.sha256;

  function status(m: ModelConfig): ModelStatus {
    const rt = runtime.get(m.id);
    const base = {
      id: m.id,
      purpose: m.purpose,
      sizeBytes: m.sizeBytes,
      source: new URL(m.url).host,
      ...(m.fallback ? { fallback: true } : {}),
    };
    if (rt?.state === 'downloading')
      return { ...base, state: 'downloading', progress: rt.progress ?? 0 };
    if (isReady(m)) return { ...base, state: 'ready' };
    if (rt?.state === 'invalid')
      return { ...base, state: 'invalid', ...(rt.error ? { error: rt.error } : {}) };
    return { ...base, state: 'missing' };
  }

  async function download(m: ModelConfig): Promise<void> {
    mkdirSync(opts.modelsDir, { recursive: true });
    const part = `${filePath(m)}.part`;
    const rt: Runtime = { state: 'downloading', progress: 0 };
    runtime.set(m.id, rt);
    try {
      // Plain GET: the URL is fixed in config; nothing about the learner is sent.
      const res = await fetchImpl(m.url, { method: 'GET', redirect: 'follow' });
      if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
      const total = Number(res.headers.get('content-length')) || m.sizeBytes;
      let received = 0;
      const progress = new Transform({
        transform(chunk: Buffer, _enc, cb) {
          received += chunk.length;
          rt.progress = Math.min(1, received / total);
          cb(null, chunk);
        },
      });
      await pipeline(Readable.fromWeb(res.body as never), progress, createWriteStream(part));
      if ((await sha256Of(part)) !== m.sha256) {
        throw new Error(
          'De controle van het gedownloade bestand is mislukt (checksum klopt niet).',
        );
      }
      renameSync(part, filePath(m));
      writeFileSync(markerPath(m), m.sha256);
      runtime.delete(m.id);
    } catch (err) {
      rmSync(part, { force: true });
      runtime.set(m.id, {
        state: 'invalid',
        error:
          err instanceof Error && /controle/.test(err.message)
            ? err.message
            : 'Downloaden is mislukt. Controleer de verbinding en probeer het opnieuw.',
      });
    } finally {
      opts.onChange?.();
    }
  }

  return {
    list(): ModelStatus[] {
      return opts.config.map(status);
    },
    isReady(id: string): boolean {
      return isReady(find(id));
    },
    /** Path of a verified model file, or undefined if not installed. */
    pathOf(id: string): string | undefined {
      const m = find(id);
      return isReady(m) ? filePath(m) : undefined;
    },
    /** First ready model for a purpose (main model preferred over fallback). */
    readyFor(purpose: ModelConfig['purpose']): ModelConfig | undefined {
      return opts.config
        .filter((c) => c.purpose === purpose && isReady(c))
        .sort((a, b) => Number(a.fallback ?? false) - Number(b.fallback ?? false))[0];
    },
    startDownload(id: string): void {
      const m = find(id);
      if (runtime.get(id)?.state === 'downloading' || isReady(m)) return;
      const promise = download(m);
      runtime.get(id)!.promise = promise;
    },
    async whenIdle(id: string): Promise<void> {
      await runtime.get(id)?.promise;
    },
    async importFile(id: string, source: string): Promise<ModelStatus> {
      const m = find(id);
      if (!existsSync(source)) throw invalid('Dit bestand bestaat niet.');
      if ((await sha256Of(source)) !== m.sha256) {
        throw invalid('Dit bestand is niet het juiste model (checksum klopt niet).');
      }
      mkdirSync(opts.modelsDir, { recursive: true });
      if (source !== filePath(m)) copyFileSync(source, filePath(m));
      writeFileSync(markerPath(m), m.sha256);
      runtime.delete(id);
      opts.onChange?.();
      return status(m);
    },
  };
}

/** The pinned models (bundled into the server build). */
export function loadModelConfig(): ModelConfig[] {
  return (modelsJson as { models: ModelConfig[] }).models;
}

export { AppError };
