/** Progress, history and export shapes (T105; contracts/local-api.md "Progress and review"). */
import { z } from 'zod';
import { CourseId, Level } from '../enums.js';
import { Percent, SessionScore, SessionSummary } from './sessions.js';

export const ProgressSession = z
  .object({ sessionId: z.string(), completedAt: z.string(), level: Level, overall: Percent })
  .strict();

export const WeakTag = z
  .object({
    tag: z.string(),
    /** Scored attempts on exercises with this grammar tag. */
    attempts: z.number().int().min(1),
    /** Share answered incorrectly or almost correctly. */
    errorRate: Percent,
  })
  .strict();
export type WeakTag = z.infer<typeof WeakTag>;

/** data-model.md "Derived views": progress overview per course (FR-021). */
export const CourseProgress = z
  .object({
    courseId: CourseId,
    currentLevel: Level.nullable(),
    /** Completed sessions, oldest first (the score trend). */
    sessions: z.array(ProgressSession),
    /** Mean per-skill score over the last 10 completed sessions. */
    perSkill: SessionScore.shape.perSkill,
    /** Grammar tags with the highest error rate (at least 2 scored attempts), worst first. */
    weakTags: z.array(WeakTag),
    /** Review items due now, and all review items. */
    dueReviews: z.number().int().min(0),
    reviewItems: z.number().int().min(0),
    /** Share of due review items answered correctly over the last 10 sessions (SC-006). */
    reviewAccuracy: Percent.nullable(),
    /** Share of explained mistakes answered correctly at their first review (SC-010). */
    explainedReviewAccuracy: Percent.nullable(),
    /** Share of chapter words answered correctly at their first review (002 SC-004). */
    vocabularyFirstReviewAccuracy: Percent.nullable(),
    /** The same per chapter, in learning order; chapters without reviewed words are left out. */
    vocabularyByChapter: z.array(
      z
        .object({
          chapterId: z.string(),
          number: z.number().int().min(1),
          title: z.string(),
          accuracy: Percent,
        })
        .strict(),
    ),
  })
  .strict();
export type CourseProgress = z.infer<typeof CourseProgress>;

/** One entry of the session history (FR-020), newest first. */
export const SessionHistoryItem = SessionSummary.extend({
  level: Level,
  completedAt: z.string(),
}).strict();
export type SessionHistoryItem = z.infer<typeof SessionHistoryItem>;

export const SessionHistoryQuery = z
  .object({
    limit: z.coerce.number().int().min(1).max(100).default(20),
    /** ISO date: only sessions completed before it (for paging). */
    before: z.iso.datetime().optional(),
  })
  .strict();

export const EXPORT_FORMAT_VERSION = 1;

/** The exported file (FR-024): all learner data, never course content. */
export const DataExport = z
  .object({
    formatVersion: z.literal(EXPORT_FORMAT_VERSION),
    exportedAt: z.string(),
    app: z.literal('Taal App'),
    profile: z.record(z.string(), z.unknown()),
    sessions: z.array(z.record(z.string(), z.unknown())),
    placementTests: z.array(z.record(z.string(), z.unknown())),
    reviewItems: z.array(z.record(z.string(), z.unknown())),
    /** Chapter progress (002); missing in exports made before chapters existed. */
    chapterProgress: z.array(z.record(z.string(), z.unknown())).default([]),
  })
  .strict();
export type DataExport = z.infer<typeof DataExport>;

export const DELETE_CONFIRMATION = 'VERWIJDER';
export const DeleteDataBody = z.object({ confirm: z.literal(DELETE_CONFIRMATION) }).strict();
