/** Placement test shapes (contracts/local-api.md "Placement tests", T078; research R8). */
import { z } from 'zod';
import { CourseId, Level, Result, SKILLS, Skill } from '../enums.js';
import { ExerciseView, Percent } from './sessions.js';

/** research R8 */
export const PLACEMENT_BLOCK_SIZE = 6;
export const PLACEMENT_MAX_BLOCKS = 8;
/** Questions in the chapter probe: one per chapter (002 research C10). */
export const PLACEMENT_PROBE_SIZE = 10;

export const PLACEMENT_BLOCK_KINDS = ['level', 'chapter-probe'] as const;
export const PLACEMENT_START_LEVEL = 'A2' as const;

export const PlacementPerSkill = z.object(
  Object.fromEntries(SKILLS.map((s) => [s, Percent.nullable()])) as Record<
    Skill,
    z.ZodNullable<typeof Percent>
  >,
);
export type PlacementPerSkill = z.infer<typeof PlacementPerSkill>;

export const PlacementResult = z
  .object({
    testId: z.string(),
    recommendedLevel: Level,
    /** The first chapter not mastered (002 FR-016); null when the level has no chapters. */
    recommendedChapterId: z.string().nullable(),
    perSkill: PlacementPerSkill,
    completedAt: z.string(),
    /** What the learner accepted or picked (FR-014); null until they choose. */
    chosenLevel: Level.nullable(),
    chosenChapterId: z.string().nullable(),
    /** Informational only; no time limit is enforced (FR-013). */
    elapsedMs: z.number().int().min(0),
  })
  .strict();
export type PlacementResult = z.infer<typeof PlacementResult>;

export const PlacementBlock = z
  .object({
    /** 1-based block number; at most PLACEMENT_MAX_BLOCKS. */
    number: z.number().int().min(1).max(PLACEMENT_MAX_BLOCKS),
    level: Level,
    /** `chapter-probe`: one question per chapter of the recommended level (002). */
    kind: z.enum(PLACEMENT_BLOCK_KINDS).optional(),
    exercises: z.array(ExerciseView),
  })
  .strict();
export type PlacementBlock = z.infer<typeof PlacementBlock>;

/** A placement test as the learner sees it: the current block, or the result. */
export const PlacementView = z
  .object({
    testId: z.string(),
    courseId: CourseId,
    status: z.enum(['in-progress', 'completed']),
    block: PlacementBlock.nullable(),
    /** Exercises of `block` already answered; the next one is `block.exercises[answeredInBlock]`. */
    answeredInBlock: z.number().int().min(0),
    maxBlocks: z.literal(PLACEMENT_MAX_BLOCKS),
    elapsedMs: z.number().int().min(0),
    /** True when an existing in-progress test was returned. */
    resumed: z.boolean(),
    result: PlacementResult.nullable(),
  })
  .strict();
export type PlacementView = z.infer<typeof PlacementView>;

/** During placement, feedback only says right or wrong (no expected answer). */
export const PlacementAnswerResponse = z
  .object({
    feedback: z.object({ result: Result }).strict(),
    next: z.discriminatedUnion('kind', [
      z.object({ kind: z.literal('same-block') }).strict(),
      z.object({ kind: z.literal('block'), block: PlacementBlock }).strict(),
      z.object({ kind: z.literal('completed'), result: PlacementResult }).strict(),
    ]),
  })
  .strict();
export type PlacementAnswerResponse = z.infer<typeof PlacementAnswerResponse>;

export const PlacementHistory = z
  .object({
    /** Newest first; older results are kept (US2 scenario 4). */
    results: z.array(PlacementResult),
    inProgress: z
      .object({
        testId: z.string(),
        blockNumber: z.number().int(),
        answeredInBlock: z.number().int(),
      })
      .strict()
      .nullable(),
  })
  .strict();
export type PlacementHistory = z.infer<typeof PlacementHistory>;

/** Time spent on the item, excluding pauses; added to `elapsedMs` (informational only). */
export const ActiveMs = z
  .number()
  .int()
  .min(0)
  .max(24 * 60 * 60 * 1000)
  .optional();

export const PlacementAnswerBody = z
  .object({ exerciseId: z.string().min(1), response: z.string().max(500), activeMs: ActiveMs })
  .strict();
/** The level to start at and, for a level with chapters, the starting chapter (002 FR-017). */
export const PlacementChoiceBody = z
  .object({ level: Level, chapterId: z.string().min(1).optional() })
  .strict();
