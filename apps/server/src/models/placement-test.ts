/**
 * PlacementTest (T079) — data-model.md PlacementTest.courseId, PlacementTest.status,
 * PlacementTest.blocks, PlacementTest.currentLevel, PlacementTest.recommendedLevel,
 * PlacementTest.perSkill, PlacementTest.chosenLevel, PlacementTest.startedAt,
 * PlacementTest.completedAt, PlacementTest.elapsedMs, and (002 T052) PlacementTest.blocks[].kind,
 * PlacementTest.recommendedChapterId, PlacementTest.chosenChapterId.
 *
 * States: in-progress → completed | abandoned; at most one in-progress test per course. Older
 * tests are kept for history (US2 scenario 4).
 */
import { LEVELS, PLACEMENT_BLOCK_KINDS } from '@langapp/shared';
import { mongoose } from '../db.js';
import { attemptSchema, speechTriesField } from './session.js';

const { Schema, model } = mongoose;
const percent = { type: Number, min: 0, max: 100, default: null };

const blockSchema = new Schema(
  {
    level: { type: String, enum: LEVELS, required: true },
    /** A staircase block, or the one question per chapter that finds the starting chapter. */
    kind: { type: String, enum: PLACEMENT_BLOCK_KINDS, default: 'level' },
    exerciseIds: { type: [String], required: true },
    attempts: { type: [attemptSchema], default: [] },
  },
  { _id: false },
);

const placementTestSchema = new Schema(
  {
    courseId: { type: String, required: true },
    status: {
      type: String,
      enum: ['in-progress', 'completed', 'abandoned'] as const,
      default: 'in-progress',
    },
    blocks: {
      type: [blockSchema],
      default: [],
      validate: { validator: (v: unknown[]) => v.length <= 8, message: 'at most 8 blocks' },
    },
    currentLevel: { type: String, enum: LEVELS, required: true },
    recommendedLevel: { type: String, enum: [...LEVELS, null], default: null },
    /** Null when the level has no chapters. */
    recommendedChapterId: { type: String, default: null },
    perSkill: {
      reading: percent,
      writing: percent,
      listening: percent,
      speaking: percent,
    },
    chosenLevel: { type: String, enum: [...LEVELS, null], default: null },
    chosenChapterId: { type: String, default: null },
    speechTries: speechTriesField(),
    startedAt: { type: Date, default: () => new Date() },
    completedAt: { type: Date, default: null },
    /** Informational only: no time limit is enforced (FR-013). */
    elapsedMs: { type: Number, min: 0, default: 0 },
  },
  { versionKey: false },
);

placementTestSchema.index({ courseId: 1, completedAt: -1 });
placementTestSchema.index(
  { courseId: 1 },
  {
    unique: true,
    partialFilterExpression: { status: 'in-progress' },
    name: 'one_placement_in_progress_per_course',
  },
);

export const PlacementTest = model('PlacementTest', placementTestSchema);
export type PlacementTestDocument = InstanceType<typeof PlacementTest>;
