/**
 * ReviewItem (T106; 002 T010) — data-model.md ReviewItem.courseId, ReviewItem.fsrs, and (002)
 * ReviewItem.kind, ReviewItem.itemId, ReviewItem.chapterId;
 * ReviewItem.history, ReviewItem.explained. Created on the first incorrect or almost-correct
 * answer; never deleted except by "delete all data".
 */
import { RESULTS } from '@langapp/shared';
import { mongoose } from '../db.js';

const { Schema, model } = mongoose;

const reviewItemSchema = new Schema(
  {
    courseId: { type: String, required: true },
    /** What is reviewed: an exercise (mistake) or a vocabulary item (002 research C9). */
    kind: { type: String, enum: ['exercise', 'vocabulary'] as const, required: true },
    /** Exercise id or vocabulary item id. */
    itemId: { type: String, required: true },
    /** The chapter of the item, for selection from opened chapters; null for level exercises. */
    chapterId: { type: String, default: null },
    /** ts-fsrs card state (research R7). */
    fsrs: {
      due: { type: Date, required: true },
      stability: { type: Number, required: true },
      difficulty: { type: Number, required: true },
      scheduled_days: { type: Number, required: true },
      reps: { type: Number, required: true },
      lapses: { type: Number, required: true },
      learning_steps: { type: Number, default: 0 },
      state: { type: Number, required: true },
      last_review: { type: Date, default: null },
    },
    history: {
      type: [
        new Schema(
          {
            at: { type: Date, required: true },
            result: { type: String, enum: RESULTS, required: true },
            /** The learner read an explanation for this mistake (SC-010). */
            explained: { type: Boolean, default: false },
          },
          { _id: false },
        ),
      ],
      default: [],
    },
    /** An explanation was read for the mistake that created or last lapsed this item. */
    explained: { type: Boolean, default: false },
  },
  { versionKey: false },
);

reviewItemSchema.index({ courseId: 1, kind: 1, itemId: 1 }, { unique: true });
reviewItemSchema.index({ courseId: 1, 'fsrs.due': 1 });

export const ReviewItem = model('ReviewItem', reviewItemSchema);
export type ReviewItemDocument = InstanceType<typeof ReviewItem>;
