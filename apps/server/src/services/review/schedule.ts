/**
 * FSRS scheduling (research R7, FR-022): default parameters, desired retention 0.90, no fuzz so
 * schedules are reproducible. incorrect → Again, almost → Hard, correct → Good.
 */
import { createEmptyCard, fsrs, Rating, type Card, type Grade } from 'ts-fsrs';
import type { Result } from '@langapp/shared';

export const DESIRED_RETENTION = 0.9;
export const scheduler = fsrs({ request_retention: DESIRED_RETENTION, enable_fuzz: false });

export function ratingFor(result: Result): Grade | null {
  switch (result) {
    case 'incorrect':
      return Rating.Again;
    case 'almost':
      return Rating.Hard;
    case 'correct':
      return Rating.Good;
    case 'skipped':
      return null;
  }
}

/**
 * The card after this result, or null when nothing changes: a skipped answer, or a correct
 * answer to an exercise that has no review item (only mistakes create items).
 */
export function scheduleReview(card: Card | null, result: Result, at: Date): Card | null {
  const rating = ratingFor(result);
  if (rating === null) return null;
  if (!card && rating === Rating.Good) return null;
  return scheduler.next(card ?? createEmptyCard(at), at, rating).card;
}

export type { Card };
