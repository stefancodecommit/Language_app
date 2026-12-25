/**
 * Session with embedded AnswerAttempt (T060) — data-model.md Session.courseId, Session.level,
 * Session.status, Session.exerciseIds, Session.reviewExerciseIds, Session.attempts, Session.score,
 * Session.reviewAccuracy, Session.levelUpSuggested, Session.startedAt, Session.completedAt and
 * AnswerAttempt.exerciseId, .skill, .response, .speechConfidence, .tries, .result, .points, .diff,
 * .explanation, .answeredAt.
 *
 * States: in-progress → completed | abandoned. A partial unique index keeps at most one
 * in-progress session per course.
 */
import { DIFF_CATEGORIES, LEVELS, RESULTS, SKILLS } from '@langapp/shared';
import { mongoose } from '../db.js';

const { Schema, model } = mongoose;

export const SESSION_STATUSES = ['in-progress', 'completed', 'abandoned'] as const;

/** data-model.md AnswerAttempt; embedded in Session and in PlacementTest blocks. */
export const attemptSchema = new Schema(
  {
    exerciseId: { type: String, required: true },
    skill: { type: String, enum: SKILLS, required: true },
    response: { type: String, default: '' },
    speechConfidence: { type: Number, min: 0, max: 1 },
    tries: { type: Number, min: 1, max: 3, default: 1 },
    result: { type: String, enum: RESULTS, required: true },
    points: { type: Number, enum: [0, 5, 10], required: true },
    diff: {
      category: { type: String, enum: DIFF_CATEGORIES, default: 'none' },
      positions: { type: [Number], default: [] },
    },
    /** The accepted answer the response was compared with; diff positions refer to it. */
    closest: { type: String, default: '' },
    explanation: {
      type: new Schema({ text: String, model: String, createdAt: Date }, { _id: false }),
      default: null,
    },
    answeredAt: { type: Date, default: () => new Date() },
  },
  { _id: false },
);

const percent = { type: Number, min: 0, max: 100 };

/** Uncertain speech tries per exercise, before the attempt is stored (max 3). */
export function speechTriesField() {
  return {
    type: [
      new Schema(
        { exerciseId: { type: String, required: true }, tries: { type: Number, min: 1, max: 3 } },
        { _id: false },
      ),
    ],
    default: [],
  };
}

const sessionSchema = new Schema(
  {
    courseId: { type: String, required: true },
    level: { type: String, enum: LEVELS, required: true },
    /** A chapter round or a mixed session (002 data-model.md Session.kind). */
    kind: { type: String, enum: ['chapter', 'mixed'] as const, default: 'mixed' },
    /** The chapter of a chapter round (002 data-model.md Session.chapterId); null for mixed. */
    chapterId: { type: String, default: null },
    status: { type: String, enum: SESSION_STATUSES, default: 'in-progress' },
    exerciseIds: {
      type: [String],
      validate: {
        validator: (v: string[]) => v.length >= 1 && v.length <= 20 && new Set(v).size === v.length,
        message: 'needs 1–20 unique exercises',
      },
    },
    reviewExerciseIds: { type: [String], default: [] },
    attempts: { type: [attemptSchema], default: [] },
    speechTries: speechTriesField(),
    score: {
      type: new Schema(
        {
          overall: percent,
          perSkill: {
            reading: { ...percent, default: null },
            writing: { ...percent, default: null },
            listening: { ...percent, default: null },
            speaking: { ...percent, default: null },
          },
        },
        { _id: false },
      ),
      default: null,
    },
    reviewAccuracy: { ...percent, default: null },
    levelUpSuggested: { type: Boolean, default: false },
    startedAt: { type: Date, default: () => new Date() },
    completedAt: { type: Date, default: null },
  },
  { versionKey: false },
);

sessionSchema.index({ courseId: 1, completedAt: 1 });
// At most one in-progress session per course and chapter (mixed sessions: chapterId null), so a
// half-finished mixed session never blocks a chapter round or vice versa (002).
sessionSchema.index(
  { courseId: 1, chapterId: 1 },
  {
    unique: true,
    partialFilterExpression: { status: 'in-progress' },
    name: 'one_in_progress_per_course_chapter',
  },
);

export const Session = model('Session', sessionSchema);
export type SessionDocument = InstanceType<typeof Session>;
