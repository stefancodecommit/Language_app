import { Router } from 'express';
import type { CourseSummary } from '@langapp/shared';
import { Course } from '../models/course.js';

/** GET /courses — courses with installed content (FR-001). */
export function coursesRouter(): Router {
  const r = Router();
  r.get('/courses', async (_req, res) => {
    const courses = await Course.find({ levels: { $ne: [] } })
      .sort({ _id: 1 })
      .lean();
    const body: CourseSummary[] = courses.map((c) => ({
      id: c._id as string,
      name: c.name as string,
      levels: c.levels as CourseSummary['levels'],
      scriptDirection: c.scriptDirection as 'ltr' | 'rtl',
    }));
    res.json(body);
  });
  return r;
}
