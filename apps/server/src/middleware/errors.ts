import type { ErrorRequestHandler, RequestHandler } from 'express';
import { HTTP_STATUS, type ErrorEnvelope } from '@langapp/shared';
import { ZodError } from 'zod';
import { AppError } from '../errors.js';

export const apiNotFound: RequestHandler = (_req, _res, next) => {
  next(new AppError('not_found', 'Deze functie bestaat niet.'));
};

/** Turns every error into the shared envelope (contracts/local-api.md "Common rules"). */
export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  let appErr: AppError;
  if (err instanceof AppError) {
    appErr = err;
  } else if (err instanceof ZodError) {
    appErr = new AppError('validation_failed', 'De invoer is ongeldig.', {
      issues: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    });
  } else if ((err as { type?: string }).type === 'entity.parse.failed') {
    appErr = new AppError('validation_failed', 'De invoer is ongeldig.');
  } else {
    console.error(err);
    appErr = new AppError('internal', 'Er ging iets mis. Probeer het opnieuw.');
  }
  const body: ErrorEnvelope = {
    error: {
      code: appErr.code,
      message: appErr.message,
      ...(appErr.details ? { details: appErr.details } : {}),
    },
  };
  res.status(HTTP_STATUS[appErr.code]).json(body);
};
