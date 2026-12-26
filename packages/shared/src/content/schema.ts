/**
 * Course content format (contracts/content-format.md) — the contract between content authors
 * and the app (constitution IV). Field rules follow data-model.md Course.* and Exercise.*.
 */
import { z } from 'zod';
import {
  CourseId,
  ExerciseType,
  LEVELS,
  Level,
  Skill,
  SKILL_CODE,
  TYPES_BY_SKILL,
} from '../enums.js';

export const SUPPORTED_FORMAT_VERSIONS = [1, 2] as const;

const formatVersion = z
  .number()
  .refine((v) => (SUPPORTED_FORMAT_VERSIONS as readonly number[]).includes(v), {
    message: `unsupported formatVersion (supported: ${SUPPORTED_FORMAT_VERSIONS.join(', ')})`,
  });

const nonEmpty = z.string().trim().min(1, 'must not be empty');

/** manifest.json — data-model.md Course._id, name, sourceLang, targetLang, scriptDirection, levels, contentVersion, speechLanguage. */
export const ManifestSchema = z.object({
  formatVersion,
  courseId: CourseId,
  sourceLang: z.string().regex(/^[a-z]{2,3}$/, 'must be a language code like "nl"'),
  targetLang: z.string().regex(/^[a-z]{2,3}$/, 'must be a language code like "es"'),
  name: nonEmpty,
  scriptDirection: z.enum(['ltr', 'rtl']).default('ltr'),
  speechLanguage: z.string().regex(/^[a-z]{2,3}$/, 'must be a language code like "es"'),
  contentVersion: nonEmpty,
  /**
   * The numbers in words: item n holds the ways to say n, e.g. item 1 ["uno", "una", "un"]. Speech
   * recognition writes digits ("30"); they are read as these words before an answer is checked.
   */
  numberWords: z.array(z.array(nonEmpty).min(1)).default([]),
  levels: z
    .array(Level)
    .min(1, 'must list at least one level')
    .refine((l) => new Set(l).size === l.length, 'must not repeat a level'),
});
export type Manifest = z.infer<typeof ManifestSchema>;

export const PromptSchema = z.object({
  text: nonEmpty.optional(),
  audio: nonEmpty.optional(),
  passage: nonEmpty.optional(),
});

/** One exercise — data-model.md Exercise.*. Cross-field rules are checked in `checkExercise`. */
export const ExerciseSchema = z.object({
  id: z.string(),
  skill: Skill,
  type: ExerciseType,
  instruction: nonEmpty,
  prompt: PromptSchema,
  choices: z.array(nonEmpty).optional(),
  answers: z.array(nonEmpty).min(1, 'must have at least one answer'),
  acceptAlso: z.array(nonEmpty).default([]),
  readingAid: nonEmpty.optional(),
  grammarTags: z.array(nonEmpty).default([]),
  transcript: nonEmpty.optional(),
  placement: z.boolean().default(false),
  /** Reused material: refers to a chapter source (002 data-model.md Exercise.sourceId). */
  sourceId: nonEmpty.optional(),
});
export type Exercise = z.infer<typeof ExerciseSchema>;

/** A level file is always format 1; format 2 uses chapter files (002). */
export const LevelFileSchema = z.object({
  formatVersion: z.literal(1, 'level files use formatVersion 1; chapters use formatVersion 2'),
  courseId: CourseId,
  level: Level,
  exercises: z.array(z.unknown()),
});
export type LevelFile = {
  formatVersion: number;
  courseId: string;
  level: Level;
  exercises: Exercise[];
};

export type ContentIssue = {
  file: string;
  exerciseId?: string;
  field: string;
  message: string;
};

/** `nl-es/A1.json › nl-es.A1.l.0001 › prompt.audio: file not found` (content-format rule 7). */
export function formatIssue(issue: ContentIssue): string {
  const parts = [issue.file];
  if (issue.exerciseId) parts.push(issue.exerciseId);
  parts.push(issue.field);
  return `${parts.join(' › ')}: ${issue.message}`;
}

const ID_PATTERN = new RegExp(
  `^([a-z]{2,3}-[a-z]{2,3})\\.(${LEVELS.join('|')})\\.([rwls])\\.(\\d{4})$`,
);

function zodIssues(error: z.ZodError, file: string, exerciseId?: string): ContentIssue[] {
  return error.issues.map((i) => ({
    file,
    ...(exerciseId ? { exerciseId } : {}),
    field: i.path.length ? i.path.join('.') : '(root)',
    message: i.message,
  }));
}

/** Rules 4 and 5 for a parsed exercise. */
function checkExercise(
  ex: Exercise,
  courseId: string,
  level: Level,
): Omit<ContentIssue, 'file' | 'exerciseId'>[] {
  return [...checkV1Id(ex, courseId, level), ...checkExerciseFields(ex)];
}

function checkV1Id(
  ex: Exercise,
  courseId: string,
  level: Level,
): Omit<ContentIssue, 'file' | 'exerciseId'>[] {
  const out: Omit<ContentIssue, 'file' | 'exerciseId'>[] = [];
  const m = ID_PATTERN.exec(ex.id);
  if (!m) {
    out.push({ field: 'id', message: 'must match <courseId>.<level>.<r|w|l|s>.<4 digits>' });
  } else {
    if (m[1] !== courseId) out.push({ field: 'id', message: `course part must be "${courseId}"` });
    if (m[2] !== level) out.push({ field: 'id', message: `level part must be "${level}"` });
    if (m[3] !== SKILL_CODE[ex.skill]) {
      out.push({
        field: 'id',
        message: `skill letter must be "${SKILL_CODE[ex.skill]}" for skill ${ex.skill}`,
      });
    }
  }
  return out;
}

/** Rule 5: field rules per skill and type (both formats). */
function checkExerciseFields(ex: Exercise): Omit<ContentIssue, 'file' | 'exerciseId'>[] {
  const out: Omit<ContentIssue, 'file' | 'exerciseId'>[] = [];
  if (!TYPES_BY_SKILL[ex.skill].includes(ex.type)) {
    out.push({
      field: 'type',
      message: `"${ex.type}" is not allowed for ${ex.skill} (allowed: ${TYPES_BY_SKILL[ex.skill].join(', ')})`,
    });
  }
  if (!ex.prompt.text && !ex.prompt.audio) {
    out.push({ field: 'prompt', message: 'needs prompt.text or prompt.audio' });
  }
  if ((ex.skill === 'listening' || ex.skill === 'speaking') && !ex.prompt.audio) {
    out.push({ field: 'prompt.audio', message: `required for ${ex.skill} exercises` });
  }
  if ((ex.prompt.audio || ex.skill === 'listening' || ex.skill === 'speaking') && !ex.transcript) {
    out.push({ field: 'transcript', message: 'required when the exercise has audio' });
  }
  if (ex.type === 'multiple-choice') {
    const choices = ex.choices ?? [];
    if (choices.length < 2 || choices.length > 6) {
      out.push({ field: 'choices', message: 'multiple-choice needs 2–6 choices' });
    }
    const missing = ex.answers.filter((a) => !choices.includes(a));
    if (missing.length)
      out.push({ field: 'answers', message: `not in choices: ${missing.join(', ')}` });
  }
  return out;
}

export function validateManifest(
  data: unknown,
  file: string,
): { manifest?: Manifest; issues: ContentIssue[] } {
  const parsed = ManifestSchema.safeParse(data);
  if (!parsed.success) return { issues: zodIssues(parsed.error, file) };
  return { manifest: parsed.data, issues: [] };
}

/** Validates one level file against rules 2–5 (rule 6, audio files, needs the file system). */
export function validateLevelFile(
  data: unknown,
  ctx: { file: string; manifest: Manifest },
): { level?: LevelFile; issues: ContentIssue[] } {
  const { file, manifest } = ctx;
  const head = LevelFileSchema.safeParse(data);
  if (!head.success) return { issues: zodIssues(head.error, file) };

  const issues: ContentIssue[] = [];
  const { courseId, level } = head.data;
  if (courseId !== manifest.courseId) {
    issues.push({
      file,
      field: 'courseId',
      message: `must be "${manifest.courseId}" as in the manifest`,
    });
  }
  const expectedLevel = /([ABC][12])\.json$/.exec(file)?.[1];
  if (expectedLevel && expectedLevel !== level) {
    issues.push({
      file,
      field: 'level',
      message: `must be "${expectedLevel}" to match the file name`,
    });
  }
  if (!manifest.levels.includes(level)) {
    issues.push({ file, field: 'level', message: `${level} is not listed in the manifest levels` });
  }

  const exercises: Exercise[] = [];
  const seen = new Set<string>();
  head.data.exercises.forEach((raw, index) => {
    const rawId = (raw as { id?: unknown })?.id;
    const label = typeof rawId === 'string' ? rawId : `exercises[${index}]`;
    const parsed = ExerciseSchema.safeParse(raw);
    if (!parsed.success) {
      issues.push(...zodIssues(parsed.error, file, label));
      return;
    }
    const ex = parsed.data;
    for (const i of checkExercise(ex, manifest.courseId, level))
      issues.push({ file, exerciseId: ex.id, ...i });
    if (seen.has(ex.id))
      issues.push({ file, exerciseId: ex.id, field: 'id', message: 'duplicate id' });
    seen.add(ex.id);
    exercises.push(ex);
  });

  if (issues.length) return { issues };
  return { level: { formatVersion: head.data.formatVersion, courseId, level, exercises }, issues };
}

// ---------------------------------------------------------------------------------------------
// Format 2: chapters (002 contracts/content-format.md, data-model.md Chapter.*, VocabularyItem.*,
// Source.*). One file per chapter: metadata, lesson and exercises.
// ---------------------------------------------------------------------------------------------

/** Licences that allow reuse in the app (002 research C6); "NC" and unknown licences are not. */
export const ALLOWED_LICENCES = [
  'CC0-1.0',
  'CC-BY-2.0-FR',
  'CC-BY-4.0',
  'CC-BY-SA-4.0',
  'public-domain',
] as const;

/** data-model.md Source.id, Source.name, Source.author, Source.url, Source.licence. */
export const SourceSchema = z.object({
  id: nonEmpty,
  name: nonEmpty,
  author: nonEmpty.optional(),
  /** Shown as a link, which the desktop shell only opens for https. */
  url: z.url({ protocol: /^https$/, error: 'must be an https:// address' }),
  licence: z.enum(ALLOWED_LICENCES),
});
export type Source = z.infer<typeof SourceSchema>;

/**
 * Lesson text is structured data, never HTML (research C2). Inside text, `{{…}}` marks
 * target-language words, rendered with the course's lang and dir.
 */
export const LessonBlock = z.discriminatedUnion('type', [
  z.object({ type: z.literal('p'), text: nonEmpty }),
  z.object({ type: z.literal('list'), items: z.array(nonEmpty).min(1) }),
  z.object({
    type: z.literal('table'),
    // A header cell may be empty (the corner above a column of row labels).
    head: z.array(z.string()).min(1),
    rows: z.array(z.array(z.string())).min(1),
  }),
  z.object({
    type: z.literal('example'),
    target: nonEmpty,
    translation: nonEmpty,
    audio: nonEmpty.optional(),
    sourceId: nonEmpty.optional(),
  }),
  z.object({ type: z.literal('tip'), text: nonEmpty }),
]);
export type LessonBlock = z.infer<typeof LessonBlock>;

export const PARTS_OF_SPEECH = ['noun', 'verb', 'adjective', 'adverb', 'phrase', 'other'] as const;

/** data-model.md VocabularyItem.* */
export const VocabularyItemSchema = z.object({
  id: z.string(),
  term: nonEmpty,
  partOfSpeech: z.enum(PARTS_OF_SPEECH),
  gender: z.enum(['m', 'f', 'mf']).optional(),
  meaning: nonEmpty,
  example: z.object({ text: nonEmpty, translation: nonEmpty, audio: nonEmpty }),
  audio: nonEmpty,
  forms: z.array(nonEmpty).default([]),
  sourceId: nonEmpty.optional(),
});
export type VocabularyItem = z.infer<typeof VocabularyItemSchema>;

export const LessonTextSchema = z.object({
  kind: z.enum(['dialogue', 'text']),
  title: nonEmpty,
  audio: nonEmpty,
  lines: z
    .array(
      z.object({
        speaker: nonEmpty.optional(),
        text: nonEmpty,
        translation: nonEmpty,
        sourceId: nonEmpty.optional(),
      }),
    )
    .min(1),
  glossary: z.array(z.object({ word: nonEmpty, meaning: nonEmpty })).default([]),
  /** Optional: speaker → voice in voices.json, for `content:audio` (default: voices in turn). */
  voices: z.record(nonEmpty, nonEmpty).optional(),
});
export type LessonText = z.infer<typeof LessonTextSchema>;

/** `reviewed` is only for a check by a person; `ai-checked` is shown as such (002 FR-022). */
export const REVIEW_STATUSES = ['concept', 'ai-checked', 'reviewed'] as const;
export const ReviewStatusSchema = z.object({
  status: z.enum(REVIEW_STATUSES),
  aiDrafted: z.boolean().default(false),
  reviewer: nonEmpty.optional(),
  reviewerLevel: Level.optional(),
  date: z.iso.date().optional(),
});

/** One chapter file (data-model.md Chapter.*). Exercises are checked one by one. */
export const ChapterFileSchema = z.object({
  formatVersion: z.literal(2),
  id: z.string(),
  courseId: CourseId,
  level: Level,
  number: z.number().int().min(1),
  title: nonEmpty,
  goal: nonEmpty,
  cefr: nonEmpty,
  curriculum: z.array(nonEmpty).default([]),
  review: ReviewStatusSchema,
  sources: z.array(SourceSchema).default([]),
  lesson: z.object({
    grammar: z.object({
      title: nonEmpty,
      blocks: z.array(LessonBlock).min(1),
      /** New forms of words from earlier chapters, e.g. "comido"; known from here on (rule 13). */
      forms: z.array(nonEmpty).default([]),
    }),
    vocabulary: z.array(VocabularyItemSchema).min(1, 'needs at least one word'),
    text: LessonTextSchema,
  }),
  exercises: z.array(z.unknown()),
});
export type ChapterData = Omit<z.infer<typeof ChapterFileSchema>, 'exercises'> & {
  exercises: Exercise[];
};

/** Content targets per level (002 research C4, data-model.md Course.targets). */
export const LevelTargetsSchema = z.object({
  chapters: z.number().int().min(0),
  wordsPerChapter: z.number().int().min(0),
  exercisesPerChapter: z.number().int().min(0),
  minSkillShare: z.number().min(0).max(1),
  minSpeakingShare: z.number().min(0).max(1).optional(),
  /** This level's content must meet the targets for a release. */
  inRelease: z.boolean().default(false),
});
export const TargetsSchema = z.partialRecord(Level, LevelTargetsSchema);
export type Targets = z.infer<typeof TargetsSchema>;

/** A path in a chapter file as `<item id> › <field>`, where the item has an id of its own. */
function chapterLabel(
  data: unknown,
  path: PropertyKey[],
): Pick<ContentIssue, 'exerciseId' | 'field'> {
  const field = path.length ? path.map(String).join('.') : '(root)';
  const at = path[0] === 'lesson' && path[1] === 'vocabulary' ? 3 : 2;
  const inList = at === 3 || path[0] === 'exercises' || path[0] === 'sources';
  if (!inList || path.length <= at) return { field };
  const item = path
    .slice(0, at)
    .reduce<unknown>((o, k) => (o as Record<PropertyKey, unknown> | undefined)?.[k], data);
  const id = (item as { id?: unknown } | undefined)?.id;
  if (typeof id !== 'string') return { field };
  return {
    exerciseId: id,
    field: path[0] === 'sources' ? field : path.slice(at).map(String).join('.'),
  };
}

/** Placeholders of `content:new-chapter` that the author has not filled in. */
function placeholders(data: unknown, file: string): ContentIssue[] {
  const out: ContentIssue[] = [];
  const walk = (value: unknown, path: PropertyKey[]) => {
    if (typeof value === 'string') {
      // Upper case only: "todo" is an ordinary Spanish word.
      if (/(?<!\p{L})TODO(?!\p{L})/u.test(value))
        out.push({
          file,
          ...chapterLabel(data, path),
          message: 'placeholder not filled in (TODO)',
        });
    } else if (value && typeof value === 'object') {
      for (const [k, v] of Object.entries(value)) walk(v, [...path, k]);
    }
  };
  walk(data, []);
  return out;
}

const SKILL_BY_CODE = { r: 'reading', w: 'writing', l: 'listening', s: 'speaking' } as const;

/** Validates one chapter file against rules 8–12; rule 6/9 audio and rule 8 numbers need the folder. */
export function validateChapterFile(
  data: unknown,
  ctx: { file: string; manifest: Manifest; level: Level },
): { chapter?: ChapterData; issues: ContentIssue[]; warnings: ContentIssue[] } {
  const { file, manifest, level } = ctx;
  const head = ChapterFileSchema.safeParse(data);
  if (!head.success) {
    const issues = head.error.issues.map((i) => ({
      file,
      ...chapterLabel(data, i.path),
      message: i.message,
    }));
    return { issues, warnings: [] };
  }
  const c = head.data;
  const issues: ContentIssue[] = placeholders(data, file);
  const warnings: ContentIssue[] = [];

  // Rule 8: course, level and ids.
  if (c.courseId !== manifest.courseId) {
    issues.push({
      file,
      field: 'courseId',
      message: `must be "${manifest.courseId}" as in the manifest`,
    });
  }
  if (c.level !== level) {
    issues.push({ file, field: 'level', message: `must be "${level}" to match the folder` });
  }
  const idPattern = new RegExp(`^${manifest.courseId}\\.${level}\\.[a-z0-9]+(?:-[a-z0-9]+)*$`);
  if (!idPattern.test(c.id)) {
    issues.push({ file, field: 'id', message: `must be "${manifest.courseId}.${level}.<slug>"` });
  }
  const seen = new Set<string>();
  const unique = (id: string) => {
    if (seen.has(id)) issues.push({ file, exerciseId: id, field: 'id', message: 'duplicate id' });
    seen.add(id);
  };
  const wordPattern = new RegExp(`^${escape(c.id)}\\.v\\.\\d{3}$`);
  for (const v of c.lesson.vocabulary) {
    if (!wordPattern.test(v.id)) {
      issues.push({
        file,
        exerciseId: v.id,
        field: 'id',
        message: `must be "${c.id}.v.<3 digits>"`,
      });
    }
    unique(v.id);
  }

  const sourceIds = new Set(c.sources.map((s) => s.id));
  const checkSource = (label: string, sourceId: string | undefined) => {
    if (sourceId && !sourceIds.has(sourceId)) {
      issues.push({
        file,
        exerciseId: label,
        field: 'sourceId',
        message: `no source "${sourceId}" in this chapter`,
      });
    }
  };
  for (const v of c.lesson.vocabulary) checkSource(v.id, v.sourceId);
  c.lesson.text.lines.forEach((l, i) => checkSource(`lesson.text.lines.${i}`, l.sourceId));
  c.lesson.grammar.blocks.forEach((b, i) => {
    if (b.type === 'example') checkSource(`lesson.grammar.blocks.${i}`, b.sourceId);
  });

  const exercisePattern = new RegExp(`^${escape(c.id)}\\.([rwls])\\.(\\d{3})$`);
  const exercises: Exercise[] = [];
  c.exercises.forEach((raw, index) => {
    const rawId = (raw as { id?: unknown })?.id;
    const label = typeof rawId === 'string' ? rawId : `exercises[${index}]`;
    const parsed = ExerciseSchema.safeParse(raw);
    if (!parsed.success) {
      issues.push(...zodIssues(parsed.error, file, label));
      return;
    }
    const ex = parsed.data;
    const m = exercisePattern.exec(ex.id);
    if (!m) {
      issues.push({
        file,
        exerciseId: ex.id,
        field: 'id',
        message: `must be "${c.id}.<r|w|l|s>.<3 digits>"`,
      });
    } else if (SKILL_BY_CODE[m[1] as keyof typeof SKILL_BY_CODE] !== ex.skill) {
      issues.push({
        file,
        exerciseId: ex.id,
        field: 'id',
        message: `skill letter must be "${SKILL_CODE[ex.skill]}" for skill ${ex.skill}`,
      });
    }
    for (const i of checkExerciseFields(ex)) issues.push({ file, exerciseId: ex.id, ...i });
    checkSource(ex.id, ex.sourceId);
    unique(ex.id);
    exercises.push(ex);
  });

  // Rule 10: every skill has exercises.
  for (const skill of ['reading', 'writing', 'listening', 'speaking'] as const) {
    if (!exercises.some((e) => e.skill === skill)) {
      issues.push({ file, field: 'exercises', message: `needs at least one ${skill} exercise` });
    }
  }

  // Rule 11: review status.
  if (c.review.status === 'ai-checked') {
    if (!c.review.date) {
      issues.push({ file, field: 'review.date', message: 'required when status is "ai-checked"' });
    }
    if (c.review.reviewer) {
      issues.push({
        file,
        field: 'review.reviewer',
        message: 'only for a review by a person (status "reviewed")',
      });
    }
  }
  if (c.review.status === 'reviewed') {
    if (!c.review.reviewer) {
      issues.push({
        file,
        field: 'review.reviewer',
        message: 'required when status is "reviewed"',
      });
    }
    if (!c.review.date) {
      issues.push({ file, field: 'review.date', message: 'required when status is "reviewed"' });
    }
    if (
      ['B2', 'C1', 'C2'].includes(level) &&
      !['C1', 'C2'].includes(c.review.reviewerLevel ?? '')
    ) {
      issues.push({
        file,
        field: 'review.reviewerLevel',
        message: 'must be C1 or C2 for B2–C2 chapters',
      });
    }
  }

  // Rule 13 (warning): a placement item per chapter.
  if (exercises.length && !exercises.some((e) => e.placement)) {
    warnings.push({ file, field: 'exercises', message: 'no placement item in this chapter' });
  }

  if (issues.length) return { issues, warnings };
  return { chapter: { ...c, exercises }, issues, warnings };
}

function escape(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
