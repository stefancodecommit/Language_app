/**
 * npm run content:check-release [contentDir] — runs before packaging (002 T068, FR-022): every
 * level marked `inRelease` in targets.json must have chapters, all valid and reviewed. Without it
 * an installer could be built in which chapters are silently missing. Exits 1 otherwise. The size
 * targets are checked by `content:stats`.
 */
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatIssue } from '@langapp/shared';
import { validateCourseFolder } from '@langapp/shared/node';
import { courseFolders } from './courses.js';

export function runCheckRelease(
  contentDir: string,
  log: { out: (s: string) => void; err: (s: string) => void } = {
    out: console.log,
    err: console.error,
  },
): number {
  const folders = courseFolders(contentDir);
  const problems: string[] = folders.length ? [] : [`No courses found in ${contentDir}.`];
  for (const folder of folders) {
    const r = validateCourseFolder(contentDir, folder, { includeConcept: true });
    problems.push(...r.issues.map(formatIssue));
    if (!r.course) continue;
    for (const level of r.course.manifest.levels) {
      if (!r.course.targets[level]?.inRelease) continue;
      const errors = r.chapterIssues.filter((i) => i.file.startsWith(`${folder}/${level}/`));
      const chapters = r.course.chapters.filter((c) => c.level === level);
      problems.push(...errors.map(formatIssue));
      if (!chapters.length && !errors.length) problems.push(`${folder}/${level}: no chapters`);
      for (const c of chapters)
        if (c.review.status !== 'reviewed') problems.push(`${c.file}: not reviewed`);
    }
  }
  if (!problems.length) {
    log.out('Content is ready for release.');
    return 0;
  }
  log.err('Content is not ready for release:');
  for (const p of problems) log.err(`  ${p}`);
  return 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const here = fileURLToPath(new URL('.', import.meta.url));
  process.exit(runCheckRelease(resolve(process.argv[2] ?? join(here, '../../content'))));
}
