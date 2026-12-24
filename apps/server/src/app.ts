/**
 * The Express app (R2). Every request must come to 127.0.0.1:<port>; every /api/v1 request must
 * carry the session token. The same server also serves the built UI so the window and the API
 * share one origin (no CORS needed).
 */
import express, { Router, type NextFunction, type Request, type Response } from 'express';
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

/**
 * The same policy as the page's meta CSP (apps/web/index.html), plus what only a header can say
 * (frame-ancestors). Only our own origin: the API and the UI are served from it.
 */
export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "connect-src 'self'",
  "media-src 'self' blob:",
  "img-src 'self' data:",
  "style-src 'self' 'unsafe-inline'",
  "script-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

function securityHeaders(req: Request, res: Response, next: NextFunction) {
  res.set({
    'Content-Security-Policy': CONTENT_SECURITY_POLICY,
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Resource-Policy': 'same-origin',
  });
  // Learner data is never cached.
  if (req.path.startsWith('/api/')) res.set('Cache-Control', 'no-store');
  next();
}

export function createApp(opts: AppOptions): express.Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(hostCheck(opts.port));
  app.use(securityHeaders);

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
