/** All API routers, mounted under /api/v1 by createApp. */
import type { Router } from 'express';
import type { ModelStatus } from '@langapp/shared';
import { coursesRouter } from './courses.js';
import { profileRouter } from './profile.js';
import { systemRouter } from './system.js';
import { sessionsRouter } from './sessions.js';
import { createSessionService, type SessionService } from '../services/sessions/index.js';
import { unavailableRecogniser } from '../services/speech/index.js';

export type ApiDeps = {
  getModels: () => Promise<ModelStatus[]>;
  sessions: SessionService;
  extraRouters: Router[];
};

export function apiRouters(deps: Partial<ApiDeps> = {}): Router[] {
  const getModels = deps.getModels ?? (async () => []);
  return [
    coursesRouter(),
    profileRouter(),
    systemRouter({ getModels }),
    sessionsRouter(deps.sessions ?? createSessionService({ recogniser: unavailableRecogniser })),
    ...(deps.extraRouters ?? []),
  ];
}
