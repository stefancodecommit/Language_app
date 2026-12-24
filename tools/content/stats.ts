/**
 * Content statistics (T121; research R9): exercises per level and skill for each course, checked
 * against a target. Usage: npm run content:stats [-- --per-level 200 --skill-share 0.2]
 * Exits 1 when a course misses the target.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SKILLS, type Skill } from '@langapp/shared';

const readJson = (path: string): unknown => JSON.parse(readFileSync(path, 'utf8'));

type LevelStats = {
  level: string;
  total: number;
  perSkill: Record<Skill, number>;
  placement: number;
};
export type CourseStats = { courseId: string; levels: LevelStats[]; total: number };
export type Target = { perLevel: number; skillShare: number };

/** research R9 (to be revised by the chapters feature). */
export const R9_TARGET: Target = { perLevel: 200, skillShare: 0.2 };

export function courseStats(contentDir: string, courseId: string): CourseStats {
  const dir = join(contentDir, courseId);
  const manifest = readJson(join(dir, 'manifest.json')) as { levels: string[] };
  const levels = manifest.levels.map((level) => {
    const file = readJson(join(dir, `${level}.json`)) as {
      exercises: { skill: Skill; placement?: boolean }[];
    };
    const perSkill = Object.fromEntries(SKILLS.map((s) => [s, 0])) as Record<Skill, number>;
    for (const e of file.exercises) perSkill[e.skill]++;
    return {
      level,
      total: file.exercises.length,
      perSkill,
      placement: file.exercises.filter((e) => e.placement).length,
    };
  });
  return { courseId, levels, total: levels.reduce((n, l) => n + l.total, 0) };
}

export function meetsTarget(s: CourseStats, target: Target): { ok: boolean; problems: string[] } {
  const problems: string[] = [];
  for (const l of s.levels) {
    if (l.total < target.perLevel) {
      problems.push(`${s.courseId} ${l.level}: ${l.total} exercises, target ${target.perLevel}`);
    }
    for (const skill of SKILLS) {
      const share = l.total ? l.perSkill[skill] / l.total : 0;
      if (share < target.skillShare) {
        problems.push(
          `${s.courseId} ${l.level}: ${skill} ${Math.round(share * 100)}% of exercises, target ${Math.round(target.skillShare * 100)}%`,
        );
      }
    }
  }
  return { ok: problems.length === 0, problems };
}

export function formatStats(s: CourseStats): string {
  const row = (cells: (string | number)[]) =>
    cells.map((c, i) => String(c).padEnd(i === 0 ? 8 : 11)).join('');
  return [
    `${s.courseId}`,
    row(['Level', 'Total', ...SKILLS, 'Placement']),
    ...s.levels.map((l) =>
      row([l.level, l.total, ...SKILLS.map((k) => l.perSkill[k]), l.placement]),
    ),
    row(['Total', s.total]),
  ].join('\n');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const num = (name: string, fallback: number) => {
    const i = args.indexOf(name);
    return i >= 0 ? Number(args[i + 1]) : fallback;
  };
  const target = {
    perLevel: num('--per-level', R9_TARGET.perLevel),
    skillShare: num('--skill-share', R9_TARGET.skillShare),
  };
  const contentDir = resolve(join(fileURLToPath(new URL('.', import.meta.url)), '../../content'));
  let ok = true;
  for (const courseId of readdirSync(contentDir).filter((d) =>
    statSync(join(contentDir, d)).isDirectory(),
  )) {
    const s = courseStats(contentDir, courseId);
    console.log(formatStats(s));
    const r = meetsTarget(s, target);
    for (const p of r.problems) console.log(`  below target: ${p}`);
    ok &&= r.ok;
    console.log('');
  }
  process.exit(ok ? 0 : 1);
}
