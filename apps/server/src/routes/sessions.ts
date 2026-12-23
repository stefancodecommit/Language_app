/** Practice session routes (T065; contracts/local-api.md "Practice sessions"). */
import { Router, type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import {
  AnswerBody,
  CourseId,
  MAX_SPEECH_UPLOAD_BYTES,
  SkipBody,
  StartSessionBody,
} from '@langapp/shared';
import { invalid, notFound } from '../errors.js';
import type { SessionService } from '../services/sessions/index.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_SPEECH_UPLOAD_BYTES, files: 1, fields: 4 },
}).single('audio');

/** Parses the upload in memory and turns multer errors into validation errors. */
function speechUpload(req: Request, res: Response, next: NextFunction) {
  upload(req, res, (err: unknown) => {
    if (err instanceof multer.MulterError) {
      next(
        invalid(
          err.code === 'LIMIT_FILE_SIZE'
            ? 'De opname is te groot (maximaal 2 MB).'
            : 'De opname kon niet worden gelezen.',
        ),
      );
    } else next(err);
  });
}

const isWav = (b: Buffer) =>
  b.length > 44 &&
  b.subarray(0, 4).toString('ascii') === 'RIFF' &&
  b.subarray(8, 12).toString('ascii') === 'WAVE';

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
