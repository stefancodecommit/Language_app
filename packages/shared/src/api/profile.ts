/** Course, profile and system status shapes (contracts/local-api.md "Courses and profile"). */
import { z } from 'zod';
import { CourseId, Level } from '../enums.js';

export const CourseSummary = z.object({
  id: CourseId,
  name: z.string(),
  levels: z.array(Level),
  scriptDirection: z.enum(['ltr', 'rtl']),
});
export type CourseSummary = z.infer<typeof CourseSummary>;

export const FeatureState = z.enum(['on', 'off', 'unavailable']);
export type FeatureState = z.infer<typeof FeatureState>;

export const Features = z.object({ explanations: FeatureState, speech: FeatureState });
export type Features = z.infer<typeof Features>;

/** data-model.md LearnerProfile, as sent to the UI. */
export const LearnerProfileView = z.object({
  uiLanguage: z.literal('nl'),
  activeCourseId: CourseId.nullable(),
  courses: z.array(
    z.object({ courseId: CourseId, currentLevel: Level.nullable(), startedAt: z.string() }),
  ),
  keepRecordings: z.boolean(),
  /** The first-run setup screen was shown and left (research R12: shown once). */
  setupSeen: z.boolean(),
  features: Features,
  createdAt: z.string(),
});
export type LearnerProfileView = z.infer<typeof LearnerProfileView>;

export const ProfilePatch = z
  .object({
    activeCourseId: CourseId.nullable().optional(),
    keepRecordings: z.boolean().optional(),
    /** Can only be set, not undone. */
    setupSeen: z.literal(true).optional(),
    /** Turn an available feature off or back on; an unavailable one cannot be switched. */
    features: z
      .object({
        explanations: z.enum(['on', 'off']).optional(),
        speech: z.enum(['on', 'off']).optional(),
      })
      .strict()
      .optional(),
  })
  .strict();
export type ProfilePatch = z.infer<typeof ProfilePatch>;

export const SetLevelBody = z.object({ level: Level }).strict();

export const ModelState = z.enum(['missing', 'downloading', 'ready', 'invalid']);
export const ModelStatus = z.object({
  id: z.string(),
  purpose: z.enum(['explanations', 'speech']),
  sizeBytes: z.number(),
  /** Host the file is downloaded from, shown on the setup screen (R12: disclosed). */
  source: z.string().optional(),
  /** Smaller model used only when the main one is missing. */
  fallback: z.boolean().optional(),
  state: ModelState,
  /** 0–1 while downloading. */
  progress: z.number().min(0).max(1).optional(),
  error: z.string().optional(),
});
export type ModelStatus = z.infer<typeof ModelStatus>;

export const SystemStatus = z.object({
  contentErrors: z.array(z.string()),
  /** Content warnings (002 rule 13), e.g. unknown words; never block a course. */
  contentWarnings: z.array(z.string()).default([]),
  features: Features,
  models: z.array(ModelStatus),
});
export type SystemStatus = z.infer<typeof SystemStatus>;
