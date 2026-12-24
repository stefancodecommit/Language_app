/** T098 — spaced repetition with FSRS (research R7, FR-022). */
import { describe, expect, it } from 'vitest';
import { Rating } from 'ts-fsrs';
import {
  DESIRED_RETENTION,
  ratingFor,
  scheduleReview,
  scheduler,
} from '../../src/services/review/schedule.js';

const t0 = new Date('2026-12-01T10:00:00Z');
const days = (d: Date, n: number) => new Date(d.getTime() + n * 86_400_000);

describe('review scheduling', () => {
  it('maps results to FSRS ratings', () => {
    expect(ratingFor('incorrect')).toBe(Rating.Again);
    expect(ratingFor('almost')).toBe(Rating.Hard);
    expect(ratingFor('correct')).toBe(Rating.Good);
    expect(ratingFor('skipped')).toBeNull();
  });

  it('uses a desired retention of 0.90', () => {
    expect(DESIRED_RETENTION).toBe(0.9);
    expect(scheduler.parameters.request_retention).toBe(0.9);
  });

  it('creates a new item only on a first incorrect or almost-correct answer', () => {
    expect(scheduleReview(null, 'correct', t0)).toBeNull();
    expect(scheduleReview(null, 'skipped', t0)).toBeNull();
    const wrong = scheduleReview(null, 'incorrect', t0)!;
    expect(wrong.reps).toBe(1);
    expect(wrong.lapses).toBe(0);
    expect(wrong.due.getTime()).toBeGreaterThan(t0.getTime());
    expect(wrong.due.getTime()).toBeLessThan(days(t0, 1).getTime());
    expect(scheduleReview(null, 'almost', t0)).not.toBeNull();
  });

  it('moves the due date further out after each Good', () => {
    let card = scheduleReview(null, 'incorrect', t0)!;
    let at = card.due;
    const intervals: number[] = [];
    for (let i = 0; i < 5; i++) {
      const next = scheduleReview(card, 'correct', at)!;
      intervals.push(next.due.getTime() - at.getTime());
      card = next;
      at = next.due;
    }
    for (let i = 1; i < intervals.length; i++)
      expect(intervals[i]).toBeGreaterThan(intervals[i - 1]!);
    expect(card.due.getTime()).toBeGreaterThan(days(t0, 7).getTime());
  });

  it('brings an item back soon after a lapse', () => {
    let card = scheduleReview(null, 'incorrect', t0)!;
    for (let i = 0; i < 4; i++) card = scheduleReview(card, 'correct', card.due)!;
    const lapse = scheduleReview(card, 'incorrect', card.due)!;
    expect(lapse.lapses).toBe(1);
    expect(lapse.due.getTime() - card.due.getTime()).toBeLessThan(86_400_000);
  });

  it('skipped answers leave an existing item unchanged', () => {
    const card = scheduleReview(null, 'incorrect', t0)!;
    expect(scheduleReview(card, 'skipped', days(t0, 1))).toBeNull();
  });
});
