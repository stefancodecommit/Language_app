/**
 * Chapter progress in the database (002): course order of chapters, the next step, opening parts
 * and recording chapter rounds. Used by the chapter service and the session service.
 */
import {
  LEVELS,
  type ChapterProgressView,
  type ChapterRoundResult,
  type Level,
  type LessonPart,
} from '@langapp/shared';
import { Chapter } from '../../models/chapter.js';
import { ChapterProgress } from '../../models/chapter-progress.js';
import { applyChapterEvent, partsMissing, type ProgressState } from './progress.js';

/** All chapter ids of a course in learning order (level, then number). */
export async function chapterOrder(courseId: string): Promise<string[]> {
  const chapters = await Chapter.find({ courseId }, { level: 1, number: 1 }).lean();
  return chapters
    .sort(
      (a, b) =>
        LEVELS.indexOf(a.level as Level) - LEVELS.indexOf(b.level as Level) || a.number - b.number,
    )
    .map((c) => c._id as string);
}

/** The first chapter that is neither finished nor skipped (FR-009). */
export async function nextStepChapterId(courseId: string): Promise<string | null> {
  const order = await chapterOrder(courseId);
  const done = new Set(
    (
      await ChapterProgress.find(
        { courseId, status: { $in: ['finished', 'skipped'] } },
        { chapterId: 1 },
      ).lean()
    ).map((p) => p.chapterId),
  );
  return order.find((id) => !done.has(id)) ?? null;
}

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
