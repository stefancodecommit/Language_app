/**
 * Chapter (002 T009) — data-model.md Chapter._id, Chapter.courseId, Chapter.level, Chapter.number,
 * Chapter.title, Chapter.goal, Chapter.cefr, Chapter.curriculum, Chapter.lesson.grammar,
 * Chapter.lesson.vocabulary, Chapter.lesson.text, Chapter.review, Chapter.sources and
 * Chapter.concept and Chapter.aiChecked. A content collection, rebuilt from the chapter files at import; the lesson was
 * validated by the content schema, so it is stored as given.
 */
import { LEVELS, REVIEW_STATUSES } from '@langapp/shared';
import { mongoose } from '../db.js';

const { Schema, model } = mongoose;

const chapterSchema = new Schema(
  {
    _id: { type: String, required: true },
    courseId: { type: String, required: true },
    level: { type: String, enum: LEVELS, required: true },
    number: { type: Number, required: true, min: 1 },
    title: { type: String, required: true },
    goal: { type: String, required: true },
    cefr: { type: String, required: true },
    curriculum: { type: [String], default: [] },
    review: {
      status: { type: String, enum: REVIEW_STATUSES, required: true },
      aiDrafted: { type: Boolean, default: false },
      reviewer: String,
      reviewerLevel: { type: String, enum: LEVELS },
      date: String,
    },
    sources: {
      type: [
        new Schema(
          { id: String, name: String, author: String, url: String, licence: String },
          { _id: false },
        ),
      ],
      default: [],
    },
    lesson: {
      grammar: { type: Schema.Types.Mixed, required: true },
      vocabulary: { type: Schema.Types.Mixed, required: true },
      text: { type: Schema.Types.Mixed, required: true },
    },
    /** Derived from review.status: only imported in development builds (002 research C5). */
    concept: { type: Boolean, required: true },
    /** Derived from review.status: checked by AI only; shown as such in the app. */
    aiChecked: { type: Boolean, default: false },
    file: String,
  },
  { versionKey: false },
);

chapterSchema.index({ courseId: 1, level: 1, number: 1 });

export const Chapter = model('Chapter', chapterSchema);
export type ChapterDoc = mongoose.InferSchemaType<typeof chapterSchema>;
