/** All API routers, mounted under /api/v1 by createApp. */
import type { Router } from 'express';
import type { ModelStatus } from '@langapp/shared';
import { coursesRouter } from './courses.js';
import { profileRouter } from './profile.js';
import { systemRouter } from './system.js';

export type ApiDeps = {
  getModels: () => Promise<ModelStatus[]>;
  extraRouters: Router[];
};

export function apiRouters(deps: Partial<ApiDeps> = {}): Router[] {
  const getModels = deps.getModels ?? (async () => []);
  return [
    coursesRouter(),
    profileRouter(),
    systemRouter({ getModels }),
    ...(deps.extraRouters ?? []),
  ];
}
