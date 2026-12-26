/**
 * Progress overview and session history (T110; FR-020, FR-021, data-model.md "Derived views").
 * Everything is computed from Session, ReviewItem and the profile; nothing is stored twice.
 */
import {
  SKILLS,
  type CourseProgress,
  type Level,
  type SessionHistoryItem,
  type Skill,
  type WeakTag,
} from '@langapp/shared';
import { notFound } from '../../errors.js';
import { Chapter } from '../../models/chapter.js';
import { Course } from '../../models/course.js';
import { Exercise } from '../../models/exercise.js';
import { getOrCreateProfile } from '../../models/learner-profile.js';
import { ReviewItem } from '../../models/review-item.js';
import { Session } from '../../models/session.js';
import { orderChapters } from '../chapters/overview.js';

const RECENT_SESSIONS = 10;
const WEAK_TAG_MIN_ATTEMPTS = 2;
const WEAK_TAGS_SHOWN = 5;

const mean = (values: number[]) =>
  values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : null;

type Entry = { result: string; explained?: boolean | null };

/** SC-010: of the explained mistakes that came back, the share answered right the first time. */
export function explainedFirstReviewAccuracy(histories: Entry[][]): number | null {
  let reviewed = 0;
  let right = 0;
  for (const h of histories) {
    h.forEach((entry, i) => {
      const next = h[i + 1];
      if (!entry.explained || entry.result === 'correct' || !next) return;
      reviewed++;
      if (next.result === 'correct') right++;
    });
  }
  return reviewed ? Math.round((100 * right) / reviewed) : null;
}

type WordItem = { chapterId?: string | null; history: Entry[] };

/** SC-004 (002): of the words that were reviewed, the share answered right the first time. */
export function vocabularyFirstReviewAccuracy(items: WordItem[]): number | null {
  const first = items.flatMap((i) => i.history.slice(0, 1));
  return first.length
    ? Math.round((100 * first.filter((h) => h.result === 'correct').length) / first.length)
    : null;
}

async function vocabularyByChapter(
  courseId: string,
  words: WordItem[],
): Promise<CourseProgress['vocabularyByChapter']> {
  const chapters = await Chapter.find({ courseId }, { level: 1, number: 1, title: 1 }).lean();
  return orderChapters(
    chapters.map((c) => ({
      id: c._id as string,
      level: c.level as Level,
      number: c.number,
      title: c.title,
    })),
  ).flatMap(({ id, number, title }) => {
    const accuracy = vocabularyFirstReviewAccuracy(words.filter((w) => w.chapterId === id));
    return accuracy === null ? [] : [{ chapterId: id, number, title, accuracy }];
  });
}

export function createProgressService(deps: { now?: () => Date } = {}) {
  const now = deps.now ?? (() => new Date());

  async function requireCourse(courseId: string) {
    if (!(await Course.exists({ _id: courseId })))
      throw notFound('Deze cursus is niet geïnstalleerd.');
  }

  return {
    async progress(courseId: string): Promise<CourseProgress> {
      await requireCourse(courseId);
      const profile = (await getOrCreateProfile())!;
      const sessions = await Session.find({ courseId, status: 'completed' })
        .sort({ completedAt: 1 })
        .lean();
      const recent = sessions.slice(-RECENT_SESSIONS);

      const perSkill = Object.fromEntries(
        SKILLS.map((skill: Skill) => [
          skill,
          mean(
            recent
              .map((s) => s.score?.perSkill?.[skill])
              .filter((v): v is number => typeof v === 'number'),
          ),
        ]),
      ) as CourseProgress['perSkill'];

      // Weak grammar tags: error rate over all scored attempts in completed sessions.
      const attempts = sessions.flatMap((s) => s.attempts).filter((a) => a.result !== 'skipped');
      const tagsOf = new Map(
        (
          await Exercise.find(
            { _id: { $in: [...new Set(attempts.map((a) => a.exerciseId))] } },
            { grammarTags: 1 },
          ).lean()
        ).map((e) => [e._id as string, (e.grammarTags ?? []) as string[]]),
      );
      const counts = new Map<string, { n: number; errors: number }>();
      for (const a of attempts) {
        for (const tag of tagsOf.get(a.exerciseId) ?? []) {
          const c = counts.get(tag) ?? { n: 0, errors: 0 };
          c.n++;
          if (a.result !== 'correct') c.errors++;
          counts.set(tag, c);
        }
      }
      const weakTags: WeakTag[] = [...counts.entries()]
        .filter(([, c]) => c.n >= WEAK_TAG_MIN_ATTEMPTS && c.errors > 0)
        .map(([tag, c]) => ({
          tag,
          attempts: c.n,
          errorRate: Math.round((100 * c.errors) / c.n),
        }))
        .sort((a, b) => b.errorRate - a.errorRate || b.attempts - a.attempts)
        .slice(0, WEAK_TAGS_SHOWN);

      const items = await ReviewItem.find(
        { courseId },
        { history: 1, fsrs: 1, kind: 1, chapterId: 1 },
      ).lean();
      const words = items.filter((i) => i.kind === 'vocabulary');
      return {
        courseId,
        currentLevel:
          (profile.courses.find((c) => c.courseId === courseId)?.currentLevel as Level | null) ??
          null,
        sessions: sessions.map((s) => ({
          sessionId: String(s._id),
          completedAt: s.completedAt!.toISOString(),
          level: s.level as Level,
          overall: s.score?.overall ?? 0,
        })),
        perSkill,
        weakTags,
        dueReviews: items.filter((i) => i.fsrs?.due && i.fsrs.due <= now()).length,
        reviewItems: items.length,
        reviewAccuracy: mean(
          recent.map((s) => s.reviewAccuracy).filter((v): v is number => typeof v === 'number'),
        ),
        explainedReviewAccuracy: explainedFirstReviewAccuracy(items.map((i) => i.history)),
        vocabularyFirstReviewAccuracy: vocabularyFirstReviewAccuracy(words),
        vocabularyByChapter: await vocabularyByChapter(courseId, words),
      };
    },

    /** Completed sessions, newest first, `limit` at a time before `before` (FR-020). */
    async history(
      courseId: string,
      opts: { limit: number; before?: string | undefined },
    ): Promise<SessionHistoryItem[]> {
      await requireCourse(courseId);
      const sessions = await Session.find({
        courseId,
        status: 'completed',
        ...(opts.before ? { completedAt: { $lt: new Date(opts.before) } } : {}),
      })
        .sort({ completedAt: -1 })
        .limit(opts.limit)
        .lean();
      return sessions.map((s) => ({
        sessionId: String(s._id),
        level: s.level as Level,
        completedAt: s.completedAt!.toISOString(),
        score: {
          overall: s.score?.overall ?? 0,
          perSkill: {
            reading: s.score?.perSkill?.reading ?? null,
            writing: s.score?.perSkill?.writing ?? null,
            listening: s.score?.perSkill?.listening ?? null,
            speaking: s.score?.perSkill?.speaking ?? null,
          },
        },
        reviewAccuracy: s.reviewAccuracy ?? null,
        levelUpSuggested: s.levelUpSuggested ?? false,
      }));
    },
  };
}

export type ProgressService = ReturnType<typeof createProgressService>;
