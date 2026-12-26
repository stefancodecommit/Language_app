/** A chapter against the targets of its level (002 research C4), for warnings and statistics. */
import { SKILLS, type Skill } from '../enums.js';
import type { Targets } from './schema.js';

export type LevelTargets = NonNullable<Targets[keyof Targets]>;
export type ChapterSize = { words: number; perSkill: Record<Skill, number> };

export function countSkills(exercises: { skill: Skill }[]): Record<Skill, number> {
  const n = Object.fromEntries(SKILLS.map((s) => [s, 0])) as Record<Skill, number>;
  for (const e of exercises) n[e.skill]++;
  return n;
}

export function belowTargets(
  size: ChapterSize,
  target: LevelTargets,
): { field: string; message: string }[] {
  const out: { field: string; message: string }[] = [];
  const total = SKILLS.reduce((n, s) => n + size.perSkill[s], 0);
  if (size.words < target.wordsPerChapter)
    out.push({
      field: 'lesson.vocabulary',
      message: `${size.words} words, target ${target.wordsPerChapter}`,
    });
  if (total < target.exercisesPerChapter)
    out.push({
      field: 'exercises',
      message: `${total} exercises, target ${target.exercisesPerChapter}`,
    });
  const percent = (share: number) => `${Math.round(share * 100)}%`;
  for (const skill of SKILLS) {
    const share = total ? size.perSkill[skill] / total : 0;
    const min =
      skill === 'speaking'
        ? (target.minSpeakingShare ?? target.minSkillShare)
        : target.minSkillShare;
    if (share < min)
      out.push({
        field: 'exercises',
        message: `${skill} ${percent(share)}, target ${percent(min)}`,
      });
  }
  return out;
}
