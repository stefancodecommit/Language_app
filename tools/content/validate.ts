/**
 * npm run content:validate [contentDir] — checks every course folder against the content format
 * (001 rules 1–7, 002 rules 8–15, concept chapters included) and prints problems in the rule-7
 * format. Warnings are printed but do not fail. Exit code 0 when there are no errors, 1 otherwise.
 */
import { existsSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatIssue } from '@langapp/shared';
import { validateCourseFolder } from '@langapp/shared/node';

type Log = { out: (s: string) => void; err: (s: string) => void };

export function runValidate(
  contentDir: string,
  log: Log = { out: console.log, err: console.error },
): number {
  const folders = existsSync(contentDir)
    ? readdirSync(contentDir)
        .filter((f) => existsSync(join(contentDir, f, 'manifest.json')))
        .sort()
    : [];
  if (folders.length === 0) {
    log.err(`No courses found in ${contentDir} (a course is a folder with manifest.json).`);
    return 1;
  }
  let errors = 0;
  let warnings = 0;
  for (const folder of folders) {
    const r = validateCourseFolder(contentDir, folder, { includeConcept: true });
    for (const issue of [...r.issues, ...r.chapterIssues]) log.err(formatIssue(issue));
    for (const w of r.warnings) log.out(`warning: ${formatIssue(w)}`);
    errors += r.issues.length + r.chapterIssues.length;
    warnings += r.warnings.length;
    const course = r.course;
    if (course) {
      const chapters = course.chapters.length
        ? `${course.chapters.length} chapter${course.chapters.length === 1 ? '' : 's'} (${course.chapterLevels.join(' ')}), `
        : '';
      log.out(
        `${folder}: ${chapters}${course.exercises.length} exercises, levels ${course.levels.join(' ')}`,
      );
    }
  }
  log.out(
    `${errors} error${errors === 1 ? '' : 's'}${warnings ? `, ${warnings} warning${warnings === 1 ? '' : 's'}` : ''}`,
  );
  return errors === 0 ? 0 : 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dir = resolve(
    process.argv[2] ?? join(fileURLToPath(new URL('.', import.meta.url)), '../../content'),
  );
  process.exit(runValidate(dir));
}
