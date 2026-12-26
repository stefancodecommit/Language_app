/**
 * Content importer (T026; 002 T011): validates each course folder against the content format
 * (001 rules 1–7, 002 rules 8–15) and loads it into the Course, Chapter and Exercise collections.
 *
 * - A course is re-imported when its `contentVersion` or its files change (fingerprint).
 * - A course-level issue rejects the whole course; it is removed from the database (hidden from
 *   the learner) and every other course keeps working. A chapter error hides only that chapter.
 * - Concept chapters are imported only in development builds (LANGAPP_INCLUDE_CONCEPT=1).
 * - Learner data is never touched, apart from the one-time review-item migration (002 C9).
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { formatIssue, type ContentIssue } from '@langapp/shared';
import { readJson, validateCourseFolder, type ValidCourse } from '@langapp/shared/node';
import { mongoose } from '../../db.js';
import { Chapter } from '../../models/chapter.js';
import { Course } from '../../models/course.js';
import { Exercise } from '../../models/exercise.js';
import { ReviewItem } from '../../models/review-item.js';
import { Session } from '../../models/session.js';

export type CourseImportResult = {
  courseId: string;
  status: 'imported' | 'unchanged' | 'rejected';
  issues: (ContentIssue & { text: string })[];
};

export type ImportResult = { courses: CourseImportResult[] };

let lastResult: ImportResult = { courses: [] };
let lastWarnings: string[] = [];

/** For GET /system/status: formatted errors (and warnings) of the last import. */
export function getImportStatus(): { contentErrors: string[]; contentWarnings: string[] } {
  return {
    contentErrors: lastResult.courses.flatMap((c) => c.issues.map((i) => i.text)),
    contentWarnings: lastWarnings,
  };
}

async function removeCourse(courseId: string): Promise<void> {
  await Exercise.deleteMany({ courseId });
  await Chapter.deleteMany({ courseId });
  await Course.deleteOne({ _id: courseId });
}

/** Hash of every file in the course folder (names, sizes and JSON contents) plus the concept flag. */
function fingerprint(dir: string, includeConcept: boolean): string {
  const hash = createHash('sha1').update(includeConcept ? 'concept' : 'reviewed');
  const walk = (rel: string) => {
    for (const name of readdirSync(join(dir, rel)).sort()) {
      const path = join(dir, rel, name);
      const st = statSync(path);
      if (st.isDirectory()) walk(join(rel, name));
      else {
        hash.update(`${join(rel, name)}:${st.size}\n`);
        if (name.endsWith('.json')) hash.update(readFileSync(path));
      }
    }
  };
  walk('');
  return hash.digest('hex');
}

/**
 * 001 review items had `exerciseId` and a unique `{courseId, exerciseId}` index; 002 uses
 * `kind` + `itemId`. Converts old documents once and replaces the index.
 */
export async function migrateReviewItems(): Promise<void> {
  const coll = mongoose.connection.db!.collection('reviewitems');
  // Drop the old unique index first: removing exerciseId would make its keys collide.
  const indexes = await coll.indexes().catch(() => []);
  if (indexes.some((i) => i.name === 'courseId_1_exerciseId_1')) {
    await coll.dropIndex('courseId_1_exerciseId_1');
  }
  await coll.updateMany({ itemId: { $exists: false }, exerciseId: { $exists: true } }, [
    { $set: { kind: 'exercise', itemId: '$exerciseId', chapterId: null } },
    { $unset: 'exerciseId' },
  ]);
  await ReviewItem.createIndexes();
  // 001 allowed one in-progress session per course; 002 one per course and chapter.
  const sessions = mongoose.connection.db!.collection('sessions');
  const sessionIndexes = await sessions.indexes().catch(() => []);
  if (sessionIndexes.some((i) => i.name === 'one_in_progress_per_course')) {
    await sessions.dropIndex('one_in_progress_per_course');
    await Session.createIndexes();
  }
}

async function storeCourse(
  { manifest, exercises, chapters, levels, chapterLevels, targets }: ValidCourse,
  contentFingerprint: string,
): Promise<void> {
  await Exercise.deleteMany({ courseId: manifest.courseId });
  await Chapter.deleteMany({ courseId: manifest.courseId });
  if (chapters.length) {
    await Chapter.insertMany(
      chapters.map((c) => ({
        _id: c.id,
        courseId: c.courseId,
        level: c.level,
        number: c.number,
        title: c.title,
        goal: c.goal,
        cefr: c.cefr,
        curriculum: c.curriculum,
        review: c.review,
        sources: c.sources,
        lesson: c.lesson,
        concept: c.review.status === 'concept',
        aiChecked: c.review.status === 'ai-checked',
        file: c.file,
      })),
    );
  }
  await Exercise.insertMany(
    exercises.map((ex) => ({
      _id: ex.id,
      courseId: manifest.courseId,
      level: ex.level,
      skill: ex.skill,
      type: ex.type,
      instruction: ex.instruction,
      prompt: ex.prompt,
      choices: ex.choices,
      answers: ex.answers,
      acceptAlso: ex.acceptAlso,
      readingAid: ex.readingAid,
      grammarTags: ex.grammarTags,
      transcript: ex.transcript,
      placement: ex.placement,
      chapterId: ex.chapterId,
      sourceId: ex.sourceId,
    })),
  );
  // Write the course last, so a half-finished import is never visible as a complete course.
  await Course.replaceOne(
    { _id: manifest.courseId },
    {
      _id: manifest.courseId,
      name: manifest.name,
      sourceLang: manifest.sourceLang,
      targetLang: manifest.targetLang,
      scriptDirection: manifest.scriptDirection,
      levels,
      contentVersion: manifest.contentVersion,
      speechLanguage: manifest.speechLanguage,
      numberWords: manifest.numberWords,
      formatVersion: chapterLevels.length ? 2 : 1,
      chapterLevels,
      targets,
      contentFingerprint,
    },
    { upsert: true, runValidators: true },
  );
}

/** Imports every course folder under `contentDir` (folders without manifest.json are ignored). */
export async function importContent(
  contentDir: string,
  opts: { includeConcept?: boolean } = {},
): Promise<ImportResult> {
  const includeConcept = opts.includeConcept ?? process.env.LANGAPP_INCLUDE_CONCEPT === '1';
  await migrateReviewItems();
  const warnings: string[] = [];
  const folders = existsSync(contentDir)
    ? readdirSync(contentDir).filter((f) => existsSync(join(contentDir, f, 'manifest.json')))
    : [];
  const courses: CourseImportResult[] = [];

  for (const folder of folders.sort()) {
    // Cheap check first: skip unchanged courses without full validation.
    const peek = readJson(join(contentDir, folder, 'manifest.json'), `${folder}/manifest.json`);
    const version = (peek.data as { contentVersion?: unknown } | undefined)?.contentVersion;
    const existing = await Course.findById(folder).lean<{
      contentVersion?: string;
      contentFingerprint?: string;
    }>();
    const fp = fingerprint(join(contentDir, folder), includeConcept);
    if (
      existing &&
      typeof version === 'string' &&
      existing.contentVersion === version &&
      existing.contentFingerprint === fp
    ) {
      courses.push({ courseId: folder, status: 'unchanged', issues: [] });
      continue;
    }

    const result = validateCourseFolder(contentDir, folder, { includeConcept });
    const { course, issues } = result;
    warnings.push(...result.warnings.map(formatIssue));
    if (!course) {
      await removeCourse(folder);
      courses.push({
        courseId: folder,
        status: 'rejected',
        issues: issues.map((i) => ({ ...i, text: formatIssue(i) })),
      });
      continue;
    }
    await storeCourse(course, fp);
    courses.push({
      courseId: folder,
      status: 'imported',
      // Chapter errors hide only their chapter; they are still reported.
      issues: result.chapterIssues.map((i) => ({ ...i, text: formatIssue(i) })),
    });
  }

  // Courses whose folder disappeared are hidden too.
  await Exercise.deleteMany({ courseId: { $nin: folders } });
  await Chapter.deleteMany({ courseId: { $nin: folders } });
  await Course.deleteMany({ _id: { $nin: folders } });

  lastResult = { courses };
  lastWarnings = warnings;
  return lastResult;
}
