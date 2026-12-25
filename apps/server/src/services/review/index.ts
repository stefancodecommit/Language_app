/**
 * Review service (T107; FR-022, research R7). Keeps one ReviewItem per course and exercise,
 * updates it after every scored answer, and provides the due items for session selection.
 */
import type { Result } from '@langapp/shared';
import { ReviewItem, type ReviewItemDocument } from '../../models/review-item.js';
import type { ReviewProvider } from '../sessions/select.js';
import { scheduleReview, type Card } from './schedule.js';

const toCard = (item: ReviewItemDocument): Card =>
  ({
    due: item.fsrs!.due,
    stability: item.fsrs!.stability,
    difficulty: item.fsrs!.difficulty,
    scheduled_days: item.fsrs!.scheduled_days,
    reps: item.fsrs!.reps,
    lapses: item.fsrs!.lapses,
    learning_steps: item.fsrs!.learning_steps ?? 0,
    state: item.fsrs!.state,
    last_review: item.fsrs!.last_review ?? undefined,
    elapsed_days: 0,
  }) as Card;

const fromCard = (c: Card) => ({
  due: c.due,
  stability: c.stability,
  difficulty: c.difficulty,
  scheduled_days: c.scheduled_days,
  reps: c.reps,
  lapses: c.lapses,
  learning_steps: c.learning_steps ?? 0,
  state: c.state,
  last_review: c.last_review ?? null,
});

export function createReviewService(deps: { now?: () => Date } = {}) {
  const now = deps.now ?? (() => new Date());

  /** Due items for a course, most overdue first. */
  const dueProvider: ReviewProvider = async ({ courseId, limit }) => {
    if (limit <= 0) return [];
    const due = await ReviewItem.find(
      { courseId, kind: 'exercise', 'fsrs.due': { $lte: now() } },
      { itemId: 1 },
    )
      .sort({ 'fsrs.due': 1 })
      // More than needed: the session drops items above the chosen level.
      .limit(limit * 4)
      .lean();
    return due.map((d) => d.itemId);
  };

  return {
    dueProvider,

    /** Updates (or creates) the review item after a scored answer. */
    async record(input: {
      courseId: string;
      kind?: 'exercise' | 'vocabulary';
      itemId: string;
      chapterId?: string | null;
      result: Result;
      at?: Date;
    }): Promise<void> {
      const at = input.at ?? now();
      const kind = input.kind ?? 'exercise';
      const item = await ReviewItem.findOne({
        courseId: input.courseId,
        kind,
        itemId: input.itemId,
      });
      const next = scheduleReview(item ? toCard(item) : null, input.result, at);
      if (!next) return;
      if (!item) {
        try {
          await ReviewItem.create({
            courseId: input.courseId,
            kind,
            itemId: input.itemId,
            chapterId: input.chapterId ?? null,
            fsrs: fromCard(next),
            history: [{ at, result: input.result }],
          });
        } catch (err) {
          if ((err as { code?: number }).code !== 11000) throw err;
          // Created at the same moment by another request: apply this result to it.
          return this.record(input);
        }
        return;
      }
      item.set('fsrs', fromCard(next));
      item.history.push({ at, result: input.result, explained: false });
      // A new mistake starts a new "was it explained?" question (data-model.md).
      if (input.result !== 'correct') item.explained = false;
      await item.save();
    },

    /** The learner read an explanation for the latest mistake on this exercise. */
    async markExplained(input: { courseId: string; itemId: string }) {
      const item = await ReviewItem.findOne({ ...input, kind: 'exercise' });
      const last = item?.history.at(-1);
      if (!item || !last || last.result === 'correct') return;
      last.explained = true;
      item.explained = true;
      await item.save();
    },
  };
}

export type ReviewService = ReturnType<typeof createReviewService>;
