/** Practice session shapes (contracts/local-api.md "Practice sessions", T059). */
import { z } from 'zod';
import { CourseId, ExerciseType, Level, Result, SKILLS, Skill } from '../enums.js';
import { ChapterRoundResult } from './chapters.js';

/** An exercise as the learner sees it: never the answers, accepted alternatives or transcript. */
export const ExerciseView = z
  .object({
    id: z.string(),
    skill: Skill,
    type: ExerciseType,
    instruction: z.string(),
    prompt: z
      .object({
        text: z.string().optional(),
        /** Path relative to the course folder; served at /api/v1/courses/:courseId/audio/... */
        audio: z.string().optional(),
        passage: z.string().optional(),
      })
      .strict(),
    choices: z.array(z.string()).optional(),
    readingAid: z.string().optional(),
    isReview: z.boolean(),
  })
  .strict();
export type ExerciseView = z.infer<typeof ExerciseView>;

export const DIFF_CATEGORIES = [
  'none',
  'accent',
  'typo',
  'missing-word',
  'extra-word',
  'wrong-word',
  'word-order',
  'other',
] as const;

export const AnswerDiff = z
  .object({
    category: z.enum(DIFF_CATEGORIES),
    /** Word indices in `closest` that differ from the response. */
    positions: z.array(z.number().int().min(0)),
  })
  .strict();
export type AnswerDiff = z.infer<typeof AnswerDiff>;

export const Points = z.union([z.literal(0), z.literal(5), z.literal(10)]);

export const AttemptFeedback = z
  .object({
    exerciseId: z.string(),
    result: Result,
    points: Points,
    /** What the learner typed or chose, or the text recognised from speech. */
    response: z.string(),
    /** The expected answer (first accepted answer). */
    expected: z.string(),
    /** Other accepted answers. */
    alsoAcceptable: z.array(z.string()),
    /** The accepted answer the response was compared with; `diff.positions` refer to it. */
    closest: z.string(),
    /** Speaking: what the recogniser understood. */
    recognisedText: z.string().optional(),
    diff: AnswerDiff,
    /** Listening and speaking: the audio as text, shown after answering. */
    transcript: z.string().optional(),
    explanationAvailable: z.boolean(),
  })
  .strict();
export type AttemptFeedback = z.infer<typeof AttemptFeedback>;

export const SessionView = z
  .object({
    sessionId: z.string(),
    courseId: CourseId,
    level: Level,
    /** A chapter round or a mixed session (002 data-model.md Session.kind). */
    kind: z.enum(['chapter', 'mixed']).optional(),
    chapterId: z.string().nullable().optional(),
    exercises: z.array(ExerciseView),
    /** Feedback for exercises already answered, in order. */
    attempts: z.array(AttemptFeedback),
    /** Present when an existing session was returned: index of the next unanswered exercise. */
    resumedAt: z.number().int().min(0).optional(),
  })
  .strict();
export type SessionView = z.infer<typeof SessionView>;

export const Percent = z.number().int().min(0).max(100);

export const SessionScore = z
  .object({
    overall: Percent,
    perSkill: z.object(
      Object.fromEntries(SKILLS.map((s) => [s, Percent.nullable()])) as Record<
        Skill,
        z.ZodNullable<typeof Percent>
      >,
    ),
  })
  .strict();
export type SessionScore = z.infer<typeof SessionScore>;

export const SessionSummary = z
  .object({
    sessionId: z.string(),
    score: SessionScore,
    reviewAccuracy: Percent.nullable(),
    levelUpSuggested: z.boolean(),
    nextLevel: Level.optional(),
    /** For a chapter round: what it means for the chapter (002). */
    chapter: z.lazy(() => ChapterRoundResult).optional(),
  })
  .strict();
export type SessionSummary = z.infer<typeof SessionSummary>;

export const StartSessionBody = z.object({ level: Level }).strict();
export const AnswerBody = z
  .object({ exerciseId: z.string().min(1), response: z.string().max(500) })
  .strict();
export const SKIP_REASONS = ['no-microphone', 'no-audio', 'speech-unavailable'] as const;
export const SkipBody = z
  .object({ exerciseId: z.string().min(1), reason: z.enum(SKIP_REASONS) })
  .strict();
export type SkipReason = (typeof SKIP_REASONS)[number];

/** Speaking retries on uncertain recognition (spec edge case). */
export const MAX_SPEECH_TRIES = 3;
/** Upload limit for a recorded answer (research R5). */
export const MAX_SPEECH_UPLOAD_BYTES = 2 * 1024 * 1024;
