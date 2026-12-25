/**
 * ChapterProgress (002 T020) — data-model.md ChapterProgress.courseId, ChapterProgress.chapterId,
 * ChapterProgress.status, ChapterProgress.partsOpened, ChapterProgress.bestScore,
 * ChapterProgress.sessions, ChapterProgress.skippedByPlacement, ChapterProgress.startedAt,
 * ChapterProgress.finishedAt. "Not started" means: no document.
 */
import { mongoose } from '../db.js';

const { Schema, model } = mongoose;

const chapterProgressSchema = new Schema(
  {
    courseId: { type: String, required: true },
    chapterId: { type: String, required: true },
    status: {
      type: String,
      enum: ['in-progress', 'finished', 'skipped'] as const,
      required: true,
    },
    partsOpened: {
      grammar: { type: Date, default: null },
      vocabulary: { type: Date, default: null },
      text: { type: Date, default: null },
    },
    bestScore: { type: Number, min: 0, max: 100, default: null },
    sessions: { type: Number, min: 0, default: 0 },
    skippedByPlacement: { type: Schema.Types.ObjectId, default: null },
    startedAt: { type: Date, default: () => new Date() },
    finishedAt: { type: Date, default: null },
  },
  { versionKey: false },
);

chapterProgressSchema.index({ courseId: 1, chapterId: 1 }, { unique: true });
chapterProgressSchema.index({ courseId: 1, status: 1 });

export const ChapterProgress = model('ChapterProgress', chapterProgressSchema);
