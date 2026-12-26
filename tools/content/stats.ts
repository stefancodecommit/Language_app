/**
 * npm run content:stats [contentDir] — chapters, words and exercises per level and chapter against
 * the targets in <course>/targets.json (002 FR-020, FR-021, research C4). Levels that still use a
 * format-1 level file are listed too. Exits 1 only when a level marked `inRelease` is incomplete.
 */
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SKILLS, belowTargets, countSkills, formatIssue, type Skill } from '@langapp/shared';
import { validateCourseFolder } from '@langapp/shared/node';
import { courseFolders } from './courses.js';

export type ChapterStats = {
  number: number;
  title: string;
  words: number;
  exercises: number;
  perSkill: Record<Skill, number>;
  reviewed: boolean;
  status: 'concept' | 'ai-checked' | 'reviewed';
  unknownWords: number;
};
export type LevelStats = {
  level: string;
  chapters: ChapterStats[];
  /** Target number of chapters, when the level has targets. */
  chapterTarget: number | undefined;
  words: number;
  total: number;
  perSkill: Record<Skill, number>;
  reviewed: number;
  unknownWords: number;
  inRelease: boolean;
  /** What is missing for the targets of this level. */
  problems: string[];
};
export type CourseStats = {
  courseId: string;
  levels: LevelStats[];
  /** Errors that reject the whole course; there are no statistics then. */
  errors: string[];
};

export function courseStats(contentDir: string, courseId: string): CourseStats {
  const r = validateCourseFolder(contentDir, courseId, { includeConcept: true });
  if (!r.course) return { courseId, levels: [], errors: r.issues.map(formatIssue) };
  const { course } = r;
  const levels = course.manifest.levels.map((level): LevelStats => {
    const target = course.targets[level];
    const problems: string[] = [];
    const chapters = course.chapters
      .filter((c) => c.level === level)
      .map((c): ChapterStats => {
        const perSkill = countSkills(course.exercises.filter((e) => e.chapterId === c.id));
        const words = c.lesson.vocabulary.length;
        if (target)
          for (const p of belowTargets({ words, perSkill }, target))
            problems.push(`chapter ${c.number} ${c.title}: ${p.message}`);
        return {
          number: c.number,
          title: c.title,
          words,
          exercises: SKILLS.reduce((n, s) => n + perSkill[s], 0),
          perSkill,
          reviewed: c.review.status === 'reviewed',
          status: c.review.status,
          unknownWords: course.unknownWords.filter((u) => u.chapterId === c.id).length,
        };
      });
    const reviewed = chapters.filter((c) => c.reviewed).length;
    if (target && chapters.length < target.chapters)
      problems.unshift(`${chapters.length} chapters, target ${target.chapters}`);
    const checked = chapters.filter((c) => c.status !== 'concept').length;
    if (target && checked < chapters.length)
      problems.push(`${checked} of ${chapters.length} chapters reviewed or AI-checked`);
    const errors = r.chapterIssues.filter((i) => i.file.startsWith(`${courseId}/${level}/`)).length;
    if (errors)
      problems.push(`${errors} chapter error${errors === 1 ? '' : 's'} (npm run content:validate)`);

    const perSkill = countSkills(course.exercises.filter((e) => e.level === level));
    return {
      level,
      chapters,
      chapterTarget: target?.chapters,
      words: chapters.reduce((n, c) => n + c.words, 0),
      total: SKILLS.reduce((n, s) => n + perSkill[s], 0),
      perSkill,
      reviewed,
      unknownWords: chapters.reduce((n, c) => n + c.unknownWords, 0),
      inRelease: target?.inRelease ?? false,
      problems,
    };
  });
  return { courseId, levels, errors: [] };
}

export function formatStats(s: CourseStats): string {
  const table = (rows: (string | number)[][]) => {
    const width = rows[0]!.map((_, i) => Math.max(...rows.map((r) => String(r[i]).length)) + 2);
    return rows.map((r) =>
      r
        .map((c, i) => String(c).padEnd(width[i]!))
        .join('')
        .trimEnd(),
    );
  };
  const skills = (n: Record<Skill, number>) => SKILLS.map((k) => n[k]);
  const lines = [
    s.courseId,
    ...table([
      ['Level', 'Chapters', 'Reviewed', 'Words', 'Exercises', ...SKILLS, 'Unknown words'],
      ...s.levels.map((l) => [
        l.level,
        l.chapterTarget === undefined
          ? l.chapters.length
          : `${l.chapters.length}/${l.chapterTarget}`,
        l.reviewed,
        l.words,
        l.total,
        ...skills(l.perSkill),
        l.unknownWords,
      ]),
    ]),
  ];
  for (const l of s.levels.filter((x) => x.chapters.length)) {
    lines.push(
      '',
      ...table([
        [`${l.level} chapter`, 'Review', 'Words', 'Exercises', ...SKILLS, 'Unknown words'],
        ...l.chapters.map((c) => [
          `${c.number} ${c.title}`,
          c.status,
          c.words,
          c.exercises,
          ...skills(c.perSkill),
          c.unknownWords,
        ]),
      ]),
    );
  }
  return lines.join('\n');
}

export function runStats(contentDir: string, out: (s: string) => void = console.log): number {
  const folders = courseFolders(contentDir);
  if (!folders.length) {
    out(`No courses found in ${contentDir} (a course is a folder with manifest.json).`);
    return 1;
  }
  let ok = true;
  for (const folder of folders) {
    const s = courseStats(contentDir, folder);
    if (s.errors.length) {
      ok = false;
      out(`${folder}: not counted, the course has errors`);
      for (const e of s.errors) out(`  ${e}`);
      continue;
    }
    out(formatStats(s));
    out('');
    for (const l of s.levels) {
      for (const p of l.problems)
        out(`  ${l.level}${l.inRelease ? '' : ' (not in release)'}: ${p}`);
      if (l.inRelease && l.problems.length) ok = false;
      if (l.inRelease && !l.problems.length) out(`  ${l.level}: complete`);
    }
    out('');
  }
  return ok ? 0 : 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const here = fileURLToPath(new URL('.', import.meta.url));
  process.exit(runStats(resolve(process.argv[2] ?? join(here, '../../content'))));
}
