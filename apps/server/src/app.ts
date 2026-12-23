/**
 * The Express app (R2). Every request must come to 127.0.0.1:<port>; every /api/v1 request must
 * carry the session token. The same server also serves the built UI so the window and the API
 * share one origin (no CORS needed).
 */
import express, { Router } from 'express';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { hostCheck, tokenAuth } from './middleware/auth.js';
import { apiNotFound, errorHandler } from './middleware/errors.js';

export type AppOptions = {
  token: string;
  port: number;
  /** Folder with the built web UI (apps/web/dist); optional in tests. */
  webDir?: string;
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

  if (opts.webDir && existsSync(opts.webDir)) {
    app.use(express.static(opts.webDir, { index: 'index.html' }));
    // Client-side routes fall back to the UI's index.html.
    app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(join(opts.webDir!, 'index.html')));
  }

  app.use(errorHandler);
  return app;
}
