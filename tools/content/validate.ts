/**
 * npm run content:validate [contentDir] — checks every course folder against
 * contracts/content-format.md (rules 1–7) and prints problems in the rule-7 format.
 * Exit code 0 when there are no errors, 1 otherwise.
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
  for (const folder of folders) {
    const { course, issues } = validateCourseFolder(contentDir, folder);
    for (const issue of issues) log.err(formatIssue(issue));
    errors += issues.length;
    if (course)
      log.out(
        `${folder}: ${course.exercises.length} exercises, levels ${course.manifest.levels.join(' ')}`,
      );
  }
  log.out(`${errors} error${errors === 1 ? '' : 's'}`);
  return errors === 0 ? 0 : 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dir = resolve(
    process.argv[2] ?? join(fileURLToPath(new URL('.', import.meta.url)), '../../content'),
  );
  process.exit(runValidate(dir));
}
