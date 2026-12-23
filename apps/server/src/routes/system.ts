import { Router } from 'express';
import type { ModelStatus, SystemStatus } from '@langapp/shared';
import { getImportStatus } from '../services/content/import.js';
import { getOrCreateProfile } from '../models/learner-profile.js';
import { featuresOf } from './profile.js';

export function systemRouter(deps: { getModels: () => Promise<ModelStatus[]> }): Router {
  const r = Router();
  r.get('/system/status', async (_req, res) => {
    const profile = (await getOrCreateProfile())!;
    const body: SystemStatus = {
      ...getImportStatus(),
      features: featuresOf(profile),
      models: await deps.getModels(),
    };
    res.json(body);
  });
  return r;
}
