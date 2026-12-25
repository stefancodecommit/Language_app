/** Chapter routes (002 T023; contracts/local-api.md "Course structure and chapters"). */
import { Router, type Request } from 'express';
import { LessonPart } from '@langapp/shared';
import { invalid, notFound } from '../errors.js';
import type { ChapterService } from '../services/chapters/index.js';

const CHAPTER_ID = /^[a-z]{2,3}-[a-z]{2,3}\.(A1|A2|B1|B2|C1|C2)\.[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function chaptersRouter(chapters: ChapterService): Router {
  const r = Router();
  const id = (req: Request) => {
    const value = String(req.params.chapterId);
    if (!CHAPTER_ID.test(value)) throw notFound('Dit hoofdstuk bestaat niet.');
    return value;
  };

  r.get('/chapters/:chapterId', async (req, res) => {
    res.json(await chapters.view(id(req)));
  });

  r.post('/chapters/:chapterId/parts/:part/opened', async (req, res) => {
    const part = LessonPart.safeParse(req.params.part);
    if (!part.success) throw invalid('Onbekend onderdeel van het hoofdstuk.');
    res.json(await chapters.openPart(id(req), part.data));
  });

  r.post('/chapters/:chapterId/sessions', async (req, res) => {
    res.json(await chapters.startSession(id(req)));
  });

  return r;
}
