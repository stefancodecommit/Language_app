import type { ErrorCode } from '@langapp/shared';

/** An error that maps to the shared error envelope. `message` is Dutch and shown to the learner. */
export class AppError extends Error {
  constructor(
    public readonly code: ErrorCode,
    message: string,
    public readonly details?: Record<string, unknown>,
  ) {
    super(message);
  }
}

export const notFound = (what = 'Niet gevonden.') => new AppError('not_found', what);
export const invalid = (message: string, details?: Record<string, unknown>) =>
  new AppError('validation_failed', message, details);
