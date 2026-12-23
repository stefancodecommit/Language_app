import { timingSafeEqual } from 'node:crypto';
import type { RequestHandler } from 'express';
import { AppError } from '../errors.js';

/**
 * Rejects requests whose Host is not exactly 127.0.0.1:<port> (blocks DNS rebinding and
 * other hosts). Applies to every request, including the UI files (R2).
 */
export function hostCheck(port: number): RequestHandler {
  const allowed = `127.0.0.1:${port}`;
  return (req, _res, next) => {
    if (req.headers.host !== allowed) {
      next(new AppError('forbidden', 'Deze verbinding is niet toegestaan.'));
      return;
    }
    next();
  };
}

/** Requires `Authorization: Bearer <session token>` (R2). Compared in constant time. */
export function tokenAuth(token: string): RequestHandler {
  const expected = Buffer.from(token);
  return (req, _res, next) => {
    const header = req.headers.authorization ?? '';
    const match = /^Bearer (.+)$/.exec(header);
    const given = Buffer.from(match?.[1] ?? '');
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
      next(new AppError('unauthorized', 'Geen toegang.'));
      return;
    }
    next();
  };
}
