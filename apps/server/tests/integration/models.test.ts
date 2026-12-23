import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ModelStatus } from '@langapp/shared';
import { useTestDb } from '../helpers/db.js';
import { api, testApp } from '../helpers/app.js';
import { createModelService, type ModelConfig } from '../../src/services/models/index.js';
import { modelsRouter } from '../../src/routes/models.js';

useTestDb();

const BYTES = Buffer.from('fake model weights');
const SHA = createHash('sha256').update(BYTES).digest('hex');

function config(sha256 = SHA): ModelConfig[] {
  return [
    {
      id: 'tiny-llm',
      purpose: 'explanations',
      file: 'tiny.gguf',
      url: 'https://models.example/tiny.gguf',
      sizeBytes: BYTES.length,
      sha256,
    },
  ];
}

describe('model setup (R12, contracts/local-api.md "Model setup")', () => {
  let dir: string;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'langapp-models-'));
    fetchMock = vi.fn(
      async () =>
        new Response(BYTES, { status: 200, headers: { 'content-length': String(BYTES.length) } }),
    );
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  function setup(sha256 = SHA) {
    const models = createModelService({
      modelsDir: dir,
      config: config(sha256),
      fetchImpl: fetchMock as typeof fetch,
    });
    const app = testApp({
      getModels: async () => models.list(),
      extraRouters: [modelsRouter(models)],
    });
    return { models, client: api(app) };
  }

  it('lists models as missing before setup', async () => {
    const { client } = setup();
    const res = await client.get('/models');
    expect(res.status).toBe(200);
    expect(res.body.map((m: unknown) => ModelStatus.parse(m))).toEqual([
      {
        id: 'tiny-llm',
        purpose: 'explanations',
        sizeBytes: BYTES.length,
        source: 'models.example',
        state: 'missing',
      },
    ]);
  });

  it('downloads in the background, verifies SHA-256 and becomes ready', async () => {
    const { models, client } = setup();
    const res = await client.post('/models/tiny-llm/download');
    expect(res.status).toBe(202);
    await models.whenIdle('tiny-llm');
    expect(models.list()[0]?.state).toBe('ready');
    expect(readFileSync(join(dir, 'tiny.gguf'))).toEqual(BYTES);
    expect(models.pathOf('tiny-llm')).toBe(join(dir, 'tiny.gguf'));
  });

  it('sends no learner data: a plain GET to the configured URL, no body, no extra headers', async () => {
    const { models, client } = setup();
    await client.post('/models/tiny-llm/download').send({ anything: 'ignored' });
    await models.whenIdle('tiny-llm');
    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('https://models.example/tiny.gguf');
    expect(init?.body).toBeUndefined();
    expect(init?.headers).toBeUndefined();
    expect(init?.method ?? 'GET').toBe('GET');
  });

  it('marks a download with the wrong checksum as invalid and removes it', async () => {
    const { models, client } = setup('0'.repeat(64));
    await client.post('/models/tiny-llm/download');
    await models.whenIdle('tiny-llm');
    const [status] = models.list();
    expect(status?.state).toBe('invalid');
    expect(status?.error).toMatch(/controle/i);
    expect(existsSync(join(dir, 'tiny.gguf'))).toBe(false);
    expect(existsSync(join(dir, 'tiny.gguf.part'))).toBe(false);
  });

  it('imports a model from a local file after checking its checksum', async () => {
    const { models, client } = setup();
    const src = join(dir, 'picked-by-user.gguf');
    writeFileSync(src, BYTES);
    const res = await client.post('/models/tiny-llm/import').send({ path: src });
    expect(res.status).toBe(200);
    expect(ModelStatus.parse(res.body).state).toBe('ready');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(models.list()[0]?.state).toBe('ready');
  });

  it('rejects an imported file with the wrong checksum', async () => {
    const { client } = setup();
    const src = join(dir, 'wrong.gguf');
    writeFileSync(src, 'something else');
    const res = await client.post('/models/tiny-llm/import').send({ path: src });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('validation_failed');
  });

  it('returns 404 for an unknown model', async () => {
    const { client } = setup();
    expect((await client.post('/models/nope/download')).status).toBe(404);
  });

  it('keeps a ready model ready after a restart (no re-hash needed)', async () => {
    const { models } = setup();
    models.startDownload('tiny-llm');
    await models.whenIdle('tiny-llm');
    const again = createModelService({
      modelsDir: dir,
      config: config(),
      fetchImpl: fetchMock as typeof fetch,
    });
    expect(again.list()[0]?.state).toBe('ready');
  });
});
