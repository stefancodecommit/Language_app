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

export const SUPPORTED_FORMAT_VERSIONS = [1] as const;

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
});
export type Exercise = z.infer<typeof ExerciseSchema>;

export const LevelFileSchema = z.object({
  formatVersion,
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
