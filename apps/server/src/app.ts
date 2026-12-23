/**
 * The Express app (R2). Every request must come to 127.0.0.1:<port>; every /api/v1 request must
 * carry the session token. The same server also serves the built UI so the window and the API
 * share one origin (no CORS needed).
 */
import express, { Router } from 'express';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { COURSE_ID_PATTERN } from '@langapp/shared';
import { hostCheck, tokenAuth } from './middleware/auth.js';
import { apiNotFound, errorHandler } from './middleware/errors.js';

export type AppOptions = {
  token: string;
  port: number;
  /** Folder with the built web UI (apps/web/dist); optional in tests. */
  webDir?: string;
  /** Content folder; course audio is served from <contentDir>/<courseId>/audio. */
  contentDir?: string;
  /** Feature routers mounted under /api/v1, added by later tasks. */
  routers?: Router[];
};

export function createApp(opts: AppOptions): express.Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(hostCheck(opts.port));

  const api = Router();
  api.use(tokenAuth(opts.token));
  api.use(express.json({ limit: '1mb' }));
  api.all('/health', (_req, res) => {
    res.json({ ok: true });
  });
  for (const r of opts.routers ?? []) api.use(r);
  api.use(apiNotFound);
  app.use('/api/v1', api);

  // Course audio for the UI's <audio> element, which cannot send the API token. Public course
  // content only: nothing outside a course's audio folder is reachable.
  if (opts.contentDir) {
    const contentDir = opts.contentDir;
    app.use('/content/:courseId/audio', (req, res, next) => {
      const courseId = String(req.params.courseId);
      if (!COURSE_ID_PATTERN.test(courseId)) return next();
      return express.static(join(contentDir, courseId, 'audio'), {
        index: false,
        dotfiles: 'deny',
        fallthrough: true,
        maxAge: '1h',
      })(req, res, next);
    });
  }
  app.use('/content', (_req, res) => {
    res.status(404).end();
  });

  if (opts.webDir && existsSync(opts.webDir)) {
    app.use(express.static(opts.webDir, { index: 'index.html' }));
    // Client-side routes fall back to the UI's index.html.
    app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(join(opts.webDir!, 'index.html')));
  }

  app.use(errorHandler);
  return app;
}
