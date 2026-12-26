/** Placement test routes (T082; contracts/local-api.md "Placement tests"). */
import { Router, type Request } from 'express';
import {
  ActiveMs,
  CourseId,
  PlacementAnswerBody,
  PlacementChoiceBody,
  SkipBody,
} from '@langapp/shared';
import { z } from 'zod';
import { invalid, notFound } from '../errors.js';
import type { PlacementService } from '../services/placement/index.js';
import { isWav, speechUpload } from './upload.js';

const PlacementSkipBody = SkipBody.extend({ activeMs: ActiveMs });

export function placementRouter(placement: PlacementService): Router {
  const r = Router();
  const id = (req: Request) => String(req.params.id);
  const course = (req: Request) => {
    const c = CourseId.safeParse(req.params.courseId);
    if (!c.success) throw notFound('Deze cursus is niet geïnstalleerd.');
    return c.data;
  };

  r.post('/courses/:courseId/placement', async (req, res) => {
    res.json(await placement.start(course(req)));
  });

  r.get('/courses/:courseId/placement', async (req, res) => {
    res.json(await placement.history(course(req)));
  });

  r.get('/placement/:id', async (req, res) => {
    res.json(await placement.get(id(req)));
  });

  r.post('/placement/:id/answers', async (req, res) => {
    const b = PlacementAnswerBody.parse(req.body);
    res.json(await placement.answer(id(req), b.exerciseId, b.response, b.activeMs));
  });

  r.post('/placement/:id/answers/speech', speechUpload, async (req, res) => {
    const exerciseId = typeof req.body?.exerciseId === 'string' ? req.body.exerciseId : '';
    if (!exerciseId) throw invalid('exerciseId ontbreekt.');
    const activeMs = z.coerce
      .number()
      .int()
      .min(0)
      .optional()
      .parse(req.body?.activeMs || undefined);
    const file = req.file;
    if (!file || !isWav(file.buffer)) throw invalid('De opname moet een WAV-bestand zijn.');
    res.json(await placement.answerSpeech(id(req), exerciseId, file.buffer, activeMs));
  });

  r.post('/placement/:id/skip', async (req, res) => {
    const b = PlacementSkipBody.parse(req.body);
    res.json(await placement.skip(id(req), b.exerciseId, b.reason, b.activeMs));
  });

  r.post('/placement/:id/choice', async (req, res) => {
    const { level, chapterId } = PlacementChoiceBody.parse(req.body);
    res.json(await placement.choose(id(req), level, chapterId));
  });

  r.delete('/placement/:id', async (req, res) => {
    await placement.abandon(id(req));
    res.status(204).end();
  });

  return r;
}
