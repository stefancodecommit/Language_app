/**
 * Validates a course folder on disk against contracts/content-format.md rules 1–7.
 * Node-only (uses the file system): import from "@langapp/shared/node".
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { LEVELS, type Level } from '../enums.js';
import { unknownWords, type UnknownWord } from './known-words.js';
import { belowTargets, countSkills } from './targets.js';
import {
  TargetsSchema,
  validateChapterFile,
  validateLevelFile,
  validateManifest,
  type ChapterData,
  type Targets,
  type ContentIssue,
  type Exercise as ContentExercise,
  type Manifest,
} from './schema.js';

export function readJson(path: string, file: string): { data?: unknown; issue?: ContentIssue } {
  try {
    // Rule 1: UTF-8 JSON (BOM tolerated).
    const text = readFileSync(path, 'utf8').replace(/^\uFEFF/, '');
    return { data: JSON.parse(text) };
  } catch (err) {
    const reason = err instanceof SyntaxError ? `invalid JSON (${err.message})` : 'cannot be read';
    return { issue: { file, field: '(file)', message: reason } };
  }
}

export type ValidChapter = Omit<ChapterData, 'exercises'> & { file: string };
export type CourseExercise = ContentExercise & { level: Level; chapterId: string | null };
export type ValidCourse = {
  manifest: Manifest;
  /** Levels that have content (chapters or a level file). */
  levels: Level[];
  /** Levels whose content is chapters (data-model.md Course.chapterLevels). */
  chapterLevels: Level[];
  chapters: ValidChapter[];
  exercises: CourseExercise[];
  targets: Targets;
  /** Basic words that are always known (002 research C3). */
  lexicon: string[];
  /** Words of the included chapters that the learner has not met yet (002 rule 13). */
  unknownWords: UnknownWord[];
};

type AudioRef = { label: string; field: string; path: string };

/** Audio paths of a chapter file. Tolerant, so that a chapter with other errors is checked too. */
function chapterAudio(data: unknown): AudioRef[] {
  const c = data as {
    lesson?: {
      grammar?: { blocks?: unknown };
      vocabulary?: unknown;
      text?: { audio?: unknown };
    };
    exercises?: unknown;
  } | null;
  const refs: AudioRef[] = [];
  const add = (label: unknown, field: string, path: unknown) => {
    if (typeof path === 'string' && path) refs.push({ label: String(label), field, path });
  };
  const list = <T>(v: unknown) => (Array.isArray(v) ? (v as (T | null)[]) : []);
  for (const v of list<{ id: string; audio: string; example?: { audio?: string } }>(
    c?.lesson?.vocabulary,
  )) {
    add(v?.id, 'audio', v?.audio);
    add(v?.id, 'example.audio', v?.example?.audio);
  }
  list<{ audio?: string }>(c?.lesson?.grammar?.blocks).forEach((b, i) =>
    add(`lesson.grammar.blocks.${i}`, 'audio', b?.audio),
  );
  add('lesson.text', 'audio', c?.lesson?.text?.audio);
  for (const e of list<{ id: string; prompt?: { audio?: string } }>(c?.exercises))
    add(e?.id, 'prompt.audio', e?.prompt?.audio);
  return refs;
}

export type FolderResult = {
  course?: ValidCourse;
  /** Errors that reject the whole course (001 rule 7, manifest, level files). */
  issues: ContentIssue[];
  /** Errors that reject only their chapter (002 rule 14). */
  chapterIssues: ContentIssue[];
  /** Warnings: reported, never reject (002 rule 13). */
  warnings: ContentIssue[];
};

/**
 * Validates one course folder (001 rules 1–7, 002 rules 8–15). Levels with a folder are read as
 * chapters; other levels as format-1 level files. Concept chapters are only included with
 * `includeConcept` (development builds, 002 research C5).
 */
export function validateCourseFolder(
  contentDir: string,
  folder: string,
  opts: { includeConcept?: boolean } = {},
): FolderResult {
  const base = join(contentDir, folder);
  const manifestFile = `${folder}/manifest.json`;
  const none = { chapterIssues: [], warnings: [] };
  const m = readJson(join(base, 'manifest.json'), manifestFile);
  if (m.issue) return { issues: [m.issue], ...none };
  const { manifest, issues: manifestIssues } = validateManifest(m.data, manifestFile);
  if (!manifest) return { issues: manifestIssues, ...none };
  if (manifest.courseId !== folder) {
    return {
      issues: [
        {
          file: manifestFile,
          field: 'courseId',
          message: `must be "${folder}" to match the folder name`,
        },
      ],
      ...none,
    };
  }

  const issues: ContentIssue[] = [];
  const chapterIssues: ContentIssue[] = [];
  const warnings: ContentIssue[] = [];
  const exercises: CourseExercise[] = [];
  const chapters: ValidChapter[] = [];
  /** All readable chapters, also those left out, so that their words count as known. */
  const readable: ChapterData[] = [];
  const levels: Level[] = [];
  const chapterLevels: Level[] = [];
  const seen = new Map<string, string>();
  const claim = (id: string, file: string, into: ContentIssue[]) => {
    const other = seen.get(id);
    if (other && other !== file) {
      into.push({ file, exerciseId: id, field: 'id', message: `duplicate id (also in ${other})` });
      return false;
    }
    seen.set(id, file);
    return true;
  };

  const readLevelFile = (level: Level): boolean => {
    const file = `${folder}/${level}.json`;
    const path = join(base, `${level}.json`);
    if (!existsSync(path)) return false;
    const raw = readJson(path, file);
    if (raw.issue) {
      issues.push(raw.issue);
      return true;
    }
    const result = validateLevelFile(raw.data, { file, manifest });
    issues.push(...result.issues);
    for (const ex of result.level?.exercises ?? []) {
      claim(ex.id, file, issues);
      if (ex.prompt.audio && !isFile(join(base, ex.prompt.audio))) {
        issues.push({ file, exerciseId: ex.id, field: 'prompt.audio', message: 'file not found' });
      }
      exercises.push({ ...ex, level, chapterId: null });
    }
    return true;
  };

  for (const level of manifest.levels) {
    const levelDir = join(base, level);
    if (!isDir(levelDir)) {
      if (readLevelFile(level)) levels.push(level);
      else
        issues.push({
          file: `${folder}/${level}.json`,
          field: '(file)',
          message: 'file not found (listed in manifest levels)',
        });
      continue;
    }

    const numbers = new Map<number, string>();
    const found: { chapter: ChapterData; file: string }[] = [];
    for (const name of readdirSync(levelDir)
      .filter((n) => n.endsWith('.json'))
      .sort()) {
      const file = `${folder}/${level}/${name}`;
      const raw = readJson(join(levelDir, name), file);
      if (raw.issue) {
        chapterIssues.push(raw.issue);
        continue;
      }
      const r = validateChapterFile(raw.data, { file, manifest, level });
      // Rules 6 and 9: every audio file exists.
      const missingAudio = chapterAudio(raw.data)
        .filter((a) => !isFile(join(base, a.path)))
        .map((a) => ({ file, exerciseId: a.label, field: a.field, message: 'file not found' }));
      if (!r.chapter) {
        warnings.push(...r.warnings);
        chapterIssues.push(...r.issues, ...missingAudio);
        continue;
      }
      const c = r.chapter;
      readable.push(c);
      warnings.push(...r.warnings);
      if (c.review.status === 'concept' && !opts.includeConcept) continue;
      const own: ContentIssue[] = [];
      const other = numbers.get(c.number);
      if (other)
        own.push({ file, field: 'number', message: `${c.number} is also used by ${other}` });
      own.push(...missingAudio);
      for (const id of [
        c.id,
        ...c.lesson.vocabulary.map((v) => v.id),
        ...c.exercises.map((e) => e.id),
      ]) {
        claim(id, file, own);
      }
      if (own.length) {
        chapterIssues.push(...own);
        continue;
      }
      numbers.set(c.number, file);
      found.push({ chapter: c, file });
    }

    if (found.length) {
      levels.push(level);
      chapterLevels.push(level);
      for (const { chapter, file } of found.sort((a, b) => a.chapter.number - b.chapter.number)) {
        const { exercises: chapterExercises, ...rest } = chapter;
        chapters.push({ ...rest, file });
        for (const ex of chapterExercises) exercises.push({ ...ex, level, chapterId: chapter.id });
      }
    } else if (existsSync(join(base, `${level}.json`))) {
      warnings.push({
        file: `${folder}/${level}`,
        field: '(folder)',
        message: `no reviewed or AI-checked chapters yet; using ${folder}/${level}.json`,
      });
      readLevelFile(level);
      levels.push(level);
    } else {
      warnings.push({
        file: `${folder}/${level}`,
        field: '(folder)',
        message: 'no reviewed or AI-checked chapters yet; the level is left out',
      });
    }
  }

  const targetsRaw = existsSync(join(base, 'targets.json'))
    ? readJson(join(base, 'targets.json'), `${folder}/targets.json`)
    : { data: {} };
  const targets = TargetsSchema.safeParse(targetsRaw.data ?? {});
  if (!targets.success) {
    issues.push({
      file: `${folder}/targets.json`,
      field: '(file)',
      message: targets.error.message,
    });
  }
  const lexiconRaw = existsSync(join(base, 'lexicon.json'))
    ? (readJson(join(base, 'lexicon.json'), `${folder}/lexicon.json`).data as { words?: unknown })
    : undefined;
  const lexicon = Array.isArray(lexiconRaw?.words) ? lexiconRaw.words.map(String) : [];

  // Rule 13 (warnings): the targets of the level, and only known words.
  const levelTargets = targets.success ? targets.data : {};
  for (const c of chapters) {
    const target = levelTargets[c.level];
    const own = exercises.filter((e) => e.chapterId === c.id);
    if (target)
      for (const w of belowTargets(
        { words: c.lesson.vocabulary.length, perSkill: countSkills(own) },
        target,
      ))
        warnings.push({ file: c.file, ...w });
  }
  const files = new Map(chapters.map((c) => [c.id, c.file]));
  readable.sort((a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level) || a.number - b.number);
  const unknown = unknownWords(readable, lexicon).filter((u) => files.has(u.chapterId));
  for (const u of unknown)
    warnings.push({
      file: files.get(u.chapterId)!,
      exerciseId: u.itemId,
      field: 'text',
      message: `unknown word "${u.word}"`,
    });

  if (issues.length) return { issues, chapterIssues, warnings };
  return {
    course: {
      manifest,
      levels,
      chapterLevels,
      chapters,
      exercises,
      targets: levelTargets,
      lexicon,
      unknownWords: unknown,
    },
    issues,
    chapterIssues,
    warnings,
  };
}

function isDir(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

function isFile(path: string): boolean {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}
