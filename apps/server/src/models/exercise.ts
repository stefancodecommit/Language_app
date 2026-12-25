/** Exercise — data-model.md Exercise (content collection, rebuilt from content files). */
import { EXERCISE_TYPES, LEVELS, SKILLS } from '@langapp/shared';
import { mongoose } from '../db.js';

const { Schema, model } = mongoose;

const exerciseSchema = new Schema(
  {
    _id: { type: String, required: true },
    courseId: { type: String, required: true, ref: 'Course' },
    level: { type: String, enum: LEVELS, required: true },
    skill: { type: String, enum: SKILLS, required: true },
    type: { type: String, enum: EXERCISE_TYPES, required: true },
    instruction: { type: String, required: true, minlength: 1 },
    prompt: {
      text: String,
      audio: String,
      passage: String,
    },
    choices: { type: [String], default: undefined },
    answers: {
      type: [String],
      required: true,
      validate: { validator: (v: string[]) => v.length >= 1, message: 'needs at least one answer' },
    },
    acceptAlso: { type: [String], default: [] },
    readingAid: String,
    grammarTags: { type: [String], default: [] },
    transcript: String,
    placement: { type: Boolean, default: false },
    /** The chapter it belongs to; null for format-1 level exercises (002 data-model.md Exercise.chapterId). */
    chapterId: { type: String, default: null },
    /** Reused material (002 data-model.md Exercise.sourceId). */
    sourceId: String,
  },
  { versionKey: false },
);

exerciseSchema.index({ courseId: 1, level: 1, skill: 1 });
exerciseSchema.index({ courseId: 1, placement: 1, level: 1 });

export type ExerciseDoc = mongoose.InferSchemaType<typeof exerciseSchema>;
export const Exercise = model('Exercise', exerciseSchema);
