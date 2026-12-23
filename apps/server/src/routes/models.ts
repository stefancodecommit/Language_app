import { Router } from 'express';
import { z } from 'zod';
import type { ModelService } from '../services/models/index.js';

const ImportBody = z.object({ path: z.string().min(1) }).strict();

/** Model setup endpoints — the only ones that cause network traffic (contracts/local-api.md). */
export function modelsRouter(models: ModelService): Router {
  const r = Router();
  r.get('/models', (_req, res) => {
    res.json(models.list());
  });
  r.post('/models/:id/download', (req, res) => {
    models.startDownload(req.params.id);
    res.status(202).json(models.list().find((m) => m.id === req.params.id));
  });
  r.post('/models/:id/import', async (req, res) => {
    const { path } = ImportBody.parse(req.body);
    res.json(await models.importFile(req.params.id, path));
  });
  return r;
}
