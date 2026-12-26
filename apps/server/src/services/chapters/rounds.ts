/**
 * Chapter progress in the database (002): course order of chapters, the next step, opening parts
 * and recording chapter rounds. Used by the chapter service and the session service.
 */
import {
  levelIndex,
  type ChapterProgressView,
  type ChapterRoundResult,
  type Level,
  type LessonPart,
} from '@langapp/shared';
import type { mongoose } from '../../db.js';
import { Chapter } from '../../models/chapter.js';
import { ChapterProgress } from '../../models/chapter-progress.js';
import { applyChapterEvent, partsMissing, type ProgressState } from './progress.js';
import { orderChapters } from './overview.js';

/** All chapter ids of a course in learning order (level, then number). */
export async function chapterOrder(courseId: string): Promise<string[]> {
  const chapters = await Chapter.find({ courseId }, { level: 1, number: 1 }).lean();
  return orderChapters(
    chapters.map((c) => ({ id: c._id as string, level: c.level as Level, number: c.number })),
  ).map((c) => c.id);
}

/** The first chapter that is neither finished nor skipped (FR-009). */
export { nextStep as nextStepChapterId } from './overview.js';

export async function neighbours(courseId: string, chapterId: string) {
  const order = await chapterOrder(courseId);
  const i = order.indexOf(chapterId);
  return { previous: order[i - 1] ?? null, next: i >= 0 ? (order[i + 1] ?? null) : null };
}

async function load(courseId: string, chapterId: string): Promise<ProgressState | null> {
  const p = await ChapterProgress.findOne({ courseId, chapterId }).lean();
  if (!p) return null;
  return {
    status: p.status,
    partsOpened: {
      grammar: p.partsOpened?.grammar ?? null,
      vocabulary: p.partsOpened?.vocabulary ?? null,
      text: p.partsOpened?.text ?? null,
    },
    bestScore: p.bestScore ?? null,
    sessions: p.sessions ?? 0,
    finishedAt: p.finishedAt ?? null,
  };
}

async function save(courseId: string, chapterId: string, s: ProgressState, at: Date) {
  await ChapterProgress.updateOne(
    { courseId, chapterId },
    {
      $set: {
        status: s.status,
        partsOpened: s.partsOpened,
        bestScore: s.bestScore,
        sessions: s.sessions,
        finishedAt: s.finishedAt,
      },
      $setOnInsert: { startedAt: at },
    },
    { upsert: true },
  );
}

export function toProgressView(s: ProgressState | null): ChapterProgressView {
  const iso = (d: Date | null) => (d ? d.toISOString() : null);
  return {
    status: s?.status ?? 'not-started',
    partsOpened: {
      grammar: iso(s?.partsOpened.grammar ?? null),
      vocabulary: iso(s?.partsOpened.vocabulary ?? null),
      text: iso(s?.partsOpened.text ?? null),
    },
    bestScore: s?.bestScore ?? null,
    sessions: s?.sessions ?? 0,
    finishedAt: iso(s?.finishedAt ?? null),
  };
}

export async function getProgress(courseId: string, chapterId: string) {
  return toProgressView(await load(courseId, chapterId));
}

export async function openPart(courseId: string, chapterId: string, part: LessonPart, at: Date) {
  const next = applyChapterEvent(await load(courseId, chapterId), { type: 'open', part, at });
  await save(courseId, chapterId, next, at);
  return toProgressView(next);
}

/** Records a completed chapter round; `record: false` only reports (an idempotent re-complete). */
export async function recordChapterRound(input: {
  courseId: string;
  chapterId: string;
  score: number;
  at: Date;
  record: boolean;
}): Promise<ChapterRoundResult> {
  let state = await load(input.courseId, input.chapterId);
  if (input.record) {
    state = applyChapterEvent(state, { type: 'round', score: input.score, at: input.at });
    await save(input.courseId, input.chapterId, state, input.at);
  }
  const { next } = await neighbours(input.courseId, input.chapterId);
  return {
    chapterId: input.chapterId,
    bestScore: state?.bestScore ?? input.score,
    finished: state?.status === 'finished',
    partsMissing: state ? partsMissing(state.partsOpened) : ['grammar', 'vocabulary', 'text'],
    nextChapterId: next,
  };
}

export type OpenedChapter = {
  id: string;
  level: Level;
  /** When its vocabulary was opened, and the words in it. */
  vocabularyOpened: Date | null;
  wordIds: string[];
};

/**
 * The chapters the learner has opened, most recently opened first (FR-013). A chapter that was only
 * skipped by the placement test is not opened.
 */
export async function openedChapters(courseId: string): Promise<OpenedChapter[]> {
  const progress = await ChapterProgress.find({ courseId }).lean();
  const chapters = new Map(
    (
      await Chapter.find(
        { _id: { $in: progress.map((p) => p.chapterId) } },
        { level: 1, number: 1, 'lesson.vocabulary.id': 1 },
      ).lean()
    ).map((c) => [c._id as string, c]),
  );
  return progress
    .flatMap((p) => {
      const c = chapters.get(p.chapterId);
      const parts = Object.values(p.partsOpened ?? {}).filter((d): d is Date => d instanceof Date);
      if (!c || (p.status === 'skipped' && !parts.length && !p.sessions)) return [];
      return {
        id: p.chapterId,
        level: c.level as Level,
        number: c.number,
        openedAt: Math.min(...(parts.length ? parts : [p.startedAt]).map((d) => d.getTime())),
        vocabularyOpened: p.partsOpened?.vocabulary ?? null,
        wordIds: (c.lesson!.vocabulary as { id: string }[]).map((v) => v.id),
      };
    })
    .sort(
      (a, b) =>
        b.openedAt - a.openedAt || levelIndex(b.level) - levelIndex(a.level) || b.number - a.number,
    )
    .map(({ id, level, vocabularyOpened, wordIds }) => ({ id, level, vocabularyOpened, wordIds }));
}

/**
 * Starts the course at a chapter, or at a level's first chapter when `chapterId` is null (002
 * FR-017). Everything before it that is not finished becomes skipped by this placement test;
 * chapters from there on that an earlier choice skipped are open again.
 */
export async function startCourseAt(input: {
  courseId: string;
  level: Level;
  chapterId: string | null;
  placementId: mongoose.Types.ObjectId;
  at: Date;
}): Promise<void> {
  const { courseId, level, chapterId, placementId, at } = input;
  const chapters = await Chapter.find({ courseId }, { level: 1, number: 1 }).lean();
  const start = chapters.find((c) => c._id === chapterId)?.number ?? 0;
  const isBefore = (c: { level: string; number: number }) =>
    levelIndex(c.level as Level) < levelIndex(level) || (c.level === level && c.number < start);
  const before = chapters.filter(isBefore).map((c) => c._id as string);
  const after = chapters.filter((c) => !isBefore(c)).map((c) => c._id as string);

  if (before.length) {
    // Already skipped or finished chapters stay as they are.
    await ChapterProgress.updateMany(
      { courseId, chapterId: { $in: before }, status: 'in-progress' },
      { $set: { status: 'skipped', skippedByPlacement: placementId } },
    );
    await ChapterProgress.bulkWrite(
      before.map((id) => ({
        updateOne: {
          filter: { courseId, chapterId: id },
          update: {
            $setOnInsert: { status: 'skipped', skippedByPlacement: placementId, startedAt: at },
          },
          upsert: true,
        },
      })),
    );
  }
  const reopened = { courseId, chapterId: { $in: after }, status: 'skipped' as const };
  await ChapterProgress.deleteMany({
    ...reopened,
    sessions: 0,
    'partsOpened.grammar': null,
    'partsOpened.vocabulary': null,
    'partsOpened.text': null,
  });
  await ChapterProgress.updateMany(reopened, {
    $set: { status: 'in-progress', skippedByPlacement: null },
  });
}
