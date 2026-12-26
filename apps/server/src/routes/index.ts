/** All API routers, mounted under /api/v1 by createApp. */
import type { Router } from 'express';
import type { ModelStatus } from '@langapp/shared';
import { coursesRouter } from './courses.js';
import { profileRouter } from './profile.js';
import { systemRouter } from './system.js';
import { sessionsRouter } from './sessions.js';
import { placementRouter } from './placement.js';
import { explanationsRouter } from './explanations.js';
import { progressRouter } from './progress.js';
import { chaptersRouter } from './chapters.js';
import { sourcesRouter } from './sources.js';
import { createChapterService, type ChapterService } from '../services/chapters/index.js';
import { dataRouter } from './data.js';
import { createProgressService, type ProgressService } from '../services/progress/index.js';
import type { DataService } from '../services/data/index.js';
import { createExplanationService, type ExplanationService } from '../services/explain/index.js';
import { createPlacementService, type PlacementService } from '../services/placement/index.js';
import { createSessionService, type SessionService } from '../services/sessions/index.js';
import { unavailableRecogniser } from '../services/speech/index.js';

export type ApiDeps = {
  getModels: () => Promise<ModelStatus[]>;
  sessions: SessionService;
  placement: PlacementService;
  explanations: ExplanationService;
  progress: ProgressService;
  chapters: ChapterService;
  data: DataService;
  extraRouters: Router[];
};

export function apiRouters(deps: Partial<ApiDeps> = {}): Router[] {
  const getModels = deps.getModels ?? (async () => []);
  const sessions = deps.sessions ?? createSessionService({ recogniser: unavailableRecogniser });
  return [
    coursesRouter(),
    sourcesRouter(),
    profileRouter(),
    systemRouter({ getModels }),
    sessionsRouter(sessions),
    chaptersRouter(deps.chapters ?? createChapterService({ sessions })),
    placementRouter(
      deps.placement ?? createPlacementService({ recogniser: unavailableRecogniser }),
    ),
    explanationsRouter(deps.explanations ?? createExplanationService({ explainer: () => null })),
    progressRouter(deps.progress ?? createProgressService()),
    ...(deps.data ? [dataRouter(deps.data)] : []),
    ...(deps.extraRouters ?? []),
  ];
}
