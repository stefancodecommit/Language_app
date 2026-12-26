/** Chapter shapes (002 contracts/local-api.md "Course structure and chapters", T019). */
import { z } from 'zod';
import { CourseId, Level } from '../enums.js';
import { LessonBlock, PARTS_OF_SPEECH } from '../content/schema.js';

/** Whole percentage (defined here, not imported, to avoid a cycle with sessions.ts). */
const Percent = z.number().int().min(0).max(100);

export const LESSON_PARTS = ['grammar', 'vocabulary', 'text'] as const;
export const LessonPart = z.enum(LESSON_PARTS);
export type LessonPart = z.infer<typeof LessonPart>;

export const CHAPTER_STATUSES = ['not-started', 'in-progress', 'finished', 'skipped'] as const;
export const ChapterStatus = z.enum(CHAPTER_STATUSES);
export type ChapterStatus = z.infer<typeof ChapterStatus>;

/** A chapter counts as finished at this best round score (FR-010). */
export const CHAPTER_PASS_SCORE = 70;
/** A chapter round has at most this many exercises (002 research C8). */
export const CHAPTER_ROUND_SIZE = 20;

export const ChapterProgressView = z
  .object({
    status: ChapterStatus,
    partsOpened: z
      .object({
        grammar: z.string().nullable(),
        vocabulary: z.string().nullable(),
        text: z.string().nullable(),
      })
      .strict(),
    bestScore: Percent.nullable(),
    sessions: z.number().int().min(0),
    finishedAt: z.string().nullable(),
  })
  .strict();
export type ChapterProgressView = z.infer<typeof ChapterProgressView>;

/** A word as the learner sees it (no internal fields such as `forms`). */
export const VocabularyView = z
  .object({
    id: z.string(),
    term: z.string(),
    partOfSpeech: z.enum(PARTS_OF_SPEECH),
    gender: z.enum(['m', 'f', 'mf']).optional(),
    meaning: z.string(),
    audio: z.string(),
    example: z.object({ text: z.string(), translation: z.string(), audio: z.string() }).strict(),
  })
  .strict();
export type VocabularyView = z.infer<typeof VocabularyView>;

export const LessonTextView = z
  .object({
    kind: z.enum(['dialogue', 'text']),
    title: z.string(),
    audio: z.string(),
    lines: z.array(
      z
        .object({ speaker: z.string().optional(), text: z.string(), translation: z.string() })
        .strict(),
    ),
    glossary: z.array(z.object({ word: z.string(), meaning: z.string() }).strict()),
  })
  .strict();
export type LessonTextView = z.infer<typeof LessonTextView>;

export const ChapterView = z
  .object({
    id: z.string(),
    courseId: CourseId,
    level: Level,
    number: z.number().int().min(1),
    title: z.string(),
    goal: z.string(),
    concept: z.boolean(),
    /** Checked by AI only, not by a person (002 FR-022). */
    aiChecked: z.boolean(),
    lesson: z
      .object({
        grammar: z.object({ title: z.string(), blocks: z.array(LessonBlock) }).strict(),
        vocabulary: z.array(VocabularyView),
        text: LessonTextView,
      })
      .strict(),
    exerciseCount: z.number().int().min(0),
    progress: ChapterProgressView,
    previousChapterId: z.string().nullable(),
    nextChapterId: z.string().nullable(),
    /** This chapter is the learner's recommended next step (FR-009). */
    recommendedNext: z.boolean(),
  })
  .strict();
export type ChapterView = z.infer<typeof ChapterView>;

export const ChapterSummary = z
  .object({
    id: z.string(),
    number: z.number().int().min(1),
    title: z.string(),
    goal: z.string(),
    status: ChapterStatus,
    bestScore: Percent.nullable(),
    concept: z.boolean(),
    /** Checked by AI only, not by a person (002 FR-022). */
    aiChecked: z.boolean(),
  })
  .strict();
export type ChapterSummary = z.infer<typeof ChapterSummary>;

/** What a completed chapter round means for its chapter (SessionSummary.chapter). */
export const ChapterRoundResult = z
  .object({
    chapterId: z.string(),
    bestScore: Percent,
    finished: z.boolean(),
    /** Lesson parts still to open before the chapter can be finished. */
    partsMissing: z.array(LessonPart),
    nextChapterId: z.string().nullable(),
  })
  .strict();
export type ChapterRoundResult = z.infer<typeof ChapterRoundResult>;

/** The course overview (FR-008, FR-009): every CEFR level with its chapters. */
export const CourseOverview = z
  .object({
    courseId: CourseId,
    levels: z.array(
      z
        .object({
          level: Level,
          /** The level has chapters (otherwise "nog niet beschikbaar"). */
          available: z.boolean(),
          chapters: z.array(ChapterSummary),
          finished: z.number().int().min(0),
        })
        .strict(),
    ),
    /** The recommended next step: the first chapter not finished or skipped. */
    nextChapterId: z.string().nullable(),
  })
  .strict();
export type CourseOverview = z.infer<typeof CourseOverview>;
