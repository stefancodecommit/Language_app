/** Sources and licences (002 T066; contracts/local-api.md `GET /courses/:courseId/sources`). */
import { Router } from 'express';
import { CourseId } from '@langapp/shared';
import { notFound } from '../errors.js';
import { courseSources } from '../services/content/sources.js';

export function sourcesRouter(): Router {
  const r = Router();
  r.get('/courses/:courseId/sources', async (req, res) => {
    const courseId = CourseId.safeParse(req.params.courseId);
    if (!courseId.success) throw notFound('Deze cursus is niet geïnstalleerd.');
    res.json(await courseSources(courseId.data));
  });
  return r;
}
