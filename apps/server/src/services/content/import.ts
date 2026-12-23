/**
 * Content importer (T026): validates each course folder against contracts/content-format.md
 * rules 1–7 and loads it into the Course and Exercise collections.
 *
 * - A course is re-imported only when its manifest `contentVersion` differs from the database.
 * - Any issue rejects the whole course; it is removed from the database (hidden from the learner)
 *   and every other course keeps working. Learner data is never touched here.
 */
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { formatIssue, type ContentIssue } from '@langapp/shared';
import { readJson, validateCourseFolder, type ValidCourse } from '@langapp/shared/node';
import { Course } from '../../models/course.js';
import { Exercise } from '../../models/exercise.js';

export type CourseImportResult = {
  courseId: string;
  status: 'imported' | 'unchanged' | 'rejected';
  issues: (ContentIssue & { text: string })[];
};

export type ImportResult = { courses: CourseImportResult[] };

let lastResult: ImportResult = { courses: [] };

/** For GET /system/status: formatted errors of the last import. */
export function getImportStatus(): { contentErrors: string[] } {
  return {
    contentErrors: lastResult.courses.flatMap((c) => c.issues.map((i) => i.text)),
  };
}

async function removeCourse(courseId: string): Promise<void> {
  await Exercise.deleteMany({ courseId });
  await Course.deleteOne({ _id: courseId });
}

async function storeCourse({ manifest, exercises }: ValidCourse): Promise<void> {
  await Exercise.deleteMany({ courseId: manifest.courseId });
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
      levels: manifest.levels,
      contentVersion: manifest.contentVersion,
      speechLanguage: manifest.speechLanguage,
    },
    { upsert: true, runValidators: true },
  );
}

/** Imports every course folder under `contentDir` (folders without manifest.json are ignored). */
export async function importContent(contentDir: string): Promise<ImportResult> {
  const folders = existsSync(contentDir)
    ? readdirSync(contentDir).filter((f) => existsSync(join(contentDir, f, 'manifest.json')))
    : [];
  const courses: CourseImportResult[] = [];

  for (const folder of folders.sort()) {
    // Cheap check first: skip unchanged courses without full validation.
    const peek = readJson(join(contentDir, folder, 'manifest.json'), `${folder}/manifest.json`);
    const version = (peek.data as { contentVersion?: unknown } | undefined)?.contentVersion;
    const existing = await Course.findById(folder).lean<{ contentVersion?: string }>();
    if (existing && typeof version === 'string' && existing.contentVersion === version) {
      courses.push({ courseId: folder, status: 'unchanged', issues: [] });
      continue;
    }

    const { course, issues } = validateCourseFolder(contentDir, folder);
    if (!course) {
      await removeCourse(folder);
      courses.push({
        courseId: folder,
        status: 'rejected',
        issues: issues.map((i) => ({ ...i, text: formatIssue(i) })),
      });
      continue;
    }
    await storeCourse(course);
    courses.push({ courseId: folder, status: 'imported', issues: [] });
  }

  // Courses whose folder disappeared are hidden too.
  await Exercise.deleteMany({ courseId: { $nin: folders } });
  await Course.deleteMany({ _id: { $nin: folders } });

  lastResult = { courses };
  return lastResult;
}
