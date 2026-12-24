/** Progress and history routes (T110; contracts/local-api.md "Progress and review"). */
import { Router, type Request } from 'express';
import { CourseId, SessionHistoryQuery } from '@langapp/shared';
import { notFound } from '../errors.js';
import type { ProgressService } from '../services/progress/index.js';

export function progressRouter(progress: ProgressService): Router {
  const r = Router();
  const course = (req: Request) => {
    const c = CourseId.safeParse(req.params.courseId);
    if (!c.success) throw notFound('Deze cursus is niet geïnstalleerd.');
    return c.data;
  };

  r.get('/courses/:courseId/progress', async (req, res) => {
    res.json(await progress.progress(course(req)));
  });

  r.get('/courses/:courseId/sessions', async (req, res) => {
    const q = SessionHistoryQuery.parse(req.query);
    res.json(await progress.history(course(req), q));
  });

  return r;
}
