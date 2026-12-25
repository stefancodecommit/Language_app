/** LearnerProfile — data-model.md LearnerProfile (one document per installation). */
import { LEVELS } from '@langapp/shared';
import { mongoose } from '../db.js';

const { Schema, model } = mongoose;
const featureState = {
  type: String,
  enum: ['on', 'off', 'unavailable'] as const,
  default: 'unavailable' as const,
};

const learnerProfileSchema = new Schema(
  {
    _id: { type: String, enum: ['me'], default: 'me' },
    uiLanguage: { type: String, enum: ['nl'], default: 'nl' },
    activeCourseId: { type: String, default: null },
    courses: {
      type: [
        new Schema(
          {
            courseId: { type: String, required: true },
            currentLevel: { type: String, enum: [...LEVELS, null], default: null },
            startedAt: { type: Date, required: true, default: () => new Date() },
          },
          { _id: false },
        ),
      ],
      default: [],
    },
    keepRecordings: { type: Boolean, default: false },
    setupSeen: { type: Boolean, default: false },
    features: {
      explanations: featureState,
      speech: featureState,
    },
    createdAt: { type: Date, default: () => new Date() },
  },
  { versionKey: false },
);

export const LearnerProfile = model('LearnerProfile', learnerProfileSchema);

/** Returns the single profile, creating it on first start (upsert keeps this race-free). */
export async function getOrCreateProfile() {
  return LearnerProfile.findOneAndUpdate(
    { _id: 'me' },
    { $setOnInsert: { _id: 'me' } },
    { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
  );
}
