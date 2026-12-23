import { z } from 'zod';

/** CEFR levels in ascending order (data-model.md "Common types"). */
export const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const;
export const Level = z.enum(LEVELS);
export type Level = z.infer<typeof Level>;

export function levelIndex(level: Level): number {
  return LEVELS.indexOf(level);
}

export const SKILLS = ['reading', 'writing', 'listening', 'speaking'] as const;
export const Skill = z.enum(SKILLS);
export type Skill = z.infer<typeof Skill>;

/** One-letter code used in exercise ids, e.g. `nl-es.A1.w.0001`. */
export const SKILL_CODE: Record<Skill, 'r' | 'w' | 'l' | 's'> = {
  reading: 'r',
  writing: 'w',
  listening: 'l',
  speaking: 's',
};

export const RESULTS = ['correct', 'almost', 'incorrect', 'skipped'] as const;
export const Result = z.enum(RESULTS);
export type Result = z.infer<typeof Result>;

export const EXERCISE_TYPES = [
  'multiple-choice',
  'text-answer',
  'translate',
  'dictation',
  'speak',
] as const;
export const ExerciseType = z.enum(EXERCISE_TYPES);
export type ExerciseType = z.infer<typeof ExerciseType>;

/** Which exercise types each skill may use (data-model.md Exercise.type). */
export const TYPES_BY_SKILL: Record<Skill, readonly ExerciseType[]> = {
  reading: ['multiple-choice', 'text-answer'],
  writing: ['translate', 'text-answer'],
  listening: ['multiple-choice', 'dictation'],
  speaking: ['speak'],
};

/** `<source>-<target>`, e.g. `nl-es`. */
export const COURSE_ID_PATTERN = /^[a-z]{2,3}-[a-z]{2,3}$/;
export const CourseId = z.string().regex(COURSE_ID_PATTERN, 'must look like "nl-es"');
export type CourseId = z.infer<typeof CourseId>;
