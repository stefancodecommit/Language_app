/**
 * POST /sessions/:id/attempts/:index/explanation (T094; contracts/local-api.md "Explanations").
 * A server-sent event stream: `data: {"delta": "..."}` events, then `data: {"done": true}`. Errors
 * before the stream starts use the normal error envelope; a failure halfway sends
 * `data: {"error": {...}}` and ends the stream (FR-018: practice continues).
 */
import { Router } from 'express';
import { notFound } from '../errors.js';
import type { ExplanationService } from '../services/explain/index.js';

export function explanationsRouter(explanations: ExplanationService): Router {
  const r = Router();

  r.post('/sessions/:id/attempts/:index/explanation', async (req, res) => {
    const index = Number(req.params.index);
    if (!Number.isInteger(index) || index < 0) throw notFound('Dit antwoord bestaat niet.');
    const prepared = await explanations.prepare(String(req.params.id), index);

    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    const send = (event: unknown) => res.write(`data: ${JSON.stringify(event)}\n\n`);

    if (prepared.kind === 'stored') {
      send({ delta: prepared.text });
      send({ done: true });
      res.end();
      return;
    }

    const abort = new AbortController();
    res.on('close', () => abort.abort());
    try {
      await prepared.run((delta) => {
        if (delta) send({ delta });
      }, abort.signal);
      send({ done: true });
    } catch {
      if (!abort.signal.aborted) {
        send({
          error: {
            code: 'internal',
            message:
              'De uitleg kon niet worden gemaakt. Het juiste antwoord staat hierboven; je kunt gewoon verder oefenen.',
          },
        });
      }
    }
    res.end();
  });

  return r;
}
