/** Practice session routes (T065; contracts/local-api.md "Practice sessions"). */
import { Router, type Request } from 'express';
import { AnswerBody, CourseId, SkipBody, StartSessionBody } from '@langapp/shared';
import { invalid, notFound } from '../errors.js';
import { isWav, speechUpload } from './upload.js';
import type { SessionService } from '../services/sessions/index.js';

export function sessionsRouter(sessions: SessionService): Router {
  const r = Router();
  const id = (req: Request) => String(req.params.id);

  r.post('/courses/:courseId/sessions', async (req, res) => {
    const courseId = CourseId.safeParse(req.params.courseId);
    if (!courseId.success) throw notFound('Deze cursus is niet geïnstalleerd.');
    const { level } = StartSessionBody.parse(req.body);
    res.json(await sessions.start(courseId.data, level));
  });

  r.get('/sessions/:id', async (req, res) => {
    res.json(await sessions.get(id(req)));
  });

  r.post('/sessions/:id/answers', async (req, res) => {
    const body = AnswerBody.parse(req.body);
    res.json(await sessions.answer(id(req), body.exerciseId, body.response));
  });

  r.post('/sessions/:id/answers/speech', speechUpload, async (req, res) => {
    const exerciseId = typeof req.body?.exerciseId === 'string' ? req.body.exerciseId : '';
    if (!exerciseId) throw invalid('exerciseId ontbreekt.');
    const file = req.file;
    if (!file || !isWav(file.buffer)) throw invalid('De opname moet een WAV-bestand zijn.');
    res.json(await sessions.answerSpeech(id(req), exerciseId, file.buffer));
  });

  r.post('/sessions/:id/skip', async (req, res) => {
    const body = SkipBody.parse(req.body);
    res.json(await sessions.skip(id(req), body.exerciseId, body.reason));
  });

  r.post('/sessions/:id/complete', async (req, res) => {
    res.json(await sessions.complete(id(req)));
  });

  r.delete('/sessions/:id', async (req, res) => {
    await sessions.abandon(id(req));
    res.status(204).end();
  });

  return r;
}
