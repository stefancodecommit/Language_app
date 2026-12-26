/**
 * Course overview and next step (002 T032; FR-008, FR-009) and the chapter level-up rule
 * (FR-011). Pure rules first, then the database view.
 */
import {
  LEVELS,
  type ChapterStatus,
  type ChapterSummary,
  type CourseOverview,
  type Level,
} from '@langapp/shared';
import { notFound } from '../../errors.js';
import { Chapter } from '../../models/chapter.js';
import { ChapterProgress } from '../../models/chapter-progress.js';
import { Course } from '../../models/course.js';

type Ordered = { id: string; level: Level; number: number };

export function orderChapters<T extends Ordered>(chapters: T[]): T[] {
  return [...chapters].sort(
    (a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level) || a.number - b.number,
  );
}

/** The first chapter, in learning order, that is neither finished nor skipped. */
export function firstOpenChapter(chapters: Ordered[], statuses: Map<string, ChapterStatus>) {
  const done = (id: string) => ['finished', 'skipped'].includes(statuses.get(id) ?? 'not-started');
  return orderChapters(chapters).find((c) => !done(c.id))?.id ?? null;
}

/**
 * The next level when every chapter of `level` is finished or skipped and the course has that
 * next level; null otherwise, and for levels without chapters (the 001 rule applies there).
 */
export function chapterLevelUp(
  level: Level,
  statuses: ChapterStatus[],
  courseLevels: readonly Level[],
): Level | null {
  if (!statuses.length) return null;
  if (!statuses.every((s) => s === 'finished' || s === 'skipped')) return null;
  const next = LEVELS[LEVELS.indexOf(level) + 1];
  return next && courseLevels.includes(next) ? next : null;
}

async function load(courseId: string) {
  const chapters = (
    await Chapter.find(
      { courseId },
      { level: 1, number: 1, title: 1, goal: 1, concept: 1, aiChecked: 1 },
    ).lean()
  ).map((c) => ({
    id: c._id as string,
    level: c.level as Level,
    number: c.number,
    title: c.title,
    goal: c.goal,
    concept: c.concept,
    aiChecked: c.aiChecked,
  }));
  const progress = await ChapterProgress.find({ courseId }).lean();
  const byId = new Map(progress.map((p) => [p.chapterId, p]));
  const statuses = new Map<string, ChapterStatus>(
    chapters.map((c) => [c.id, (byId.get(c.id)?.status as ChapterStatus) ?? 'not-started']),
  );
  return { chapters: orderChapters(chapters), byId, statuses };
}

/** Statuses of all chapters of one level (for the level-up rule). */
export async function levelStatuses(courseId: string, level: Level): Promise<ChapterStatus[]> {
  const { chapters, statuses } = await load(courseId);
  return chapters.filter((c) => c.level === level).map((c) => statuses.get(c.id)!);
}

export async function nextStep(courseId: string): Promise<string | null> {
  const { chapters, statuses } = await load(courseId);
  return firstOpenChapter(chapters, statuses);
}

export async function courseOverview(courseId: string): Promise<CourseOverview> {
  if (!(await Course.exists({ _id: courseId })))
    throw notFound('Deze cursus is niet geïnstalleerd.');
  const { chapters, byId, statuses } = await load(courseId);
  return {
    courseId,
    levels: LEVELS.map((level) => {
      const list: ChapterSummary[] = chapters
        .filter((c) => c.level === level)
        .map((c) => ({
          id: c.id,
          number: c.number,
          title: c.title,
          goal: c.goal,
          status: statuses.get(c.id)!,
          bestScore: byId.get(c.id)?.bestScore ?? null,
          concept: c.concept,
          aiChecked: c.aiChecked,
        }));
      return {
        level,
        available: list.length > 0,
        chapters: list,
        finished: list.filter((c) => c.status === 'finished').length,
      };
    }),
    nextChapterId: firstOpenChapter(chapters, statuses),
  };
}
