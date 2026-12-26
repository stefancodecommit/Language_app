/**
 * Practice sessions (T064; US1, contracts/local-api.md "Practice sessions").
 * Start/resume, answer, speech answer, skip, complete and abandon.
 */
import {
  levelIndex,
  type AttemptFeedback,
  type ExerciseView,
  type Level,
  type SessionSummary,
  type SessionView,
  type Skill,
  type SkipReason,
} from '@langapp/shared';
import { AppError, invalid, notFound } from '../../errors.js';
import { mongoose } from '../../db.js';
import { Course } from '../../models/course.js';
import { Exercise, type ExerciseDoc } from '../../models/exercise.js';
import { getOrCreateProfile } from '../../models/learner-profile.js';
import { Session, type SessionDocument } from '../../models/session.js';
import { checkAnswer, checkModeFor, type CheckResult } from '../checker/index.js';
import { pointsFor, reviewAccuracy, scoreSession } from '../scoring/index.js';
import { assessRecognition, type SpeechRecogniser } from '../speech/index.js';
import {
  mixedChapters,
  mixedPool,
  noReviews,
  RECENT_CHAPTERS,
  selectExercises,
  type PoolItem,
  type ReviewProvider,
} from './select.js';
import { Chapter } from '../../models/chapter.js';
import { selectChapterRound } from '../chapters/progress.js';
import { openedChapters, recordChapterRound } from '../chapters/rounds.js';
import { chapterLevelUp, levelStatuses } from '../chapters/overview.js';
import type { ReviewService } from '../review/index.js';
import { checkRecall, loadRecallExercises } from '../review/recall.js';
import { LEVEL_UP_SESSIONS, levelUpSuggestion } from '../progress/level-up.js';

/** A content exercise, or a recall exercise generated from a chapter word (002 FR-014). */
export type Ex = Omit<ExerciseDoc, 'type'> & {
  _id: string;
  type: ExerciseView['type'];
  /** Recall: the noun without its article, which is almost right. */
  withoutArticle?: string | null;
};

export type SessionServiceDeps = {
  recogniser: SpeechRecogniser;
  /** Spaced repetition (US4): due items for new sessions, updated after every answer. */
  review?: ReviewService;
  /** Overrides the due-item source; defaults to `review.dueProvider`, or none. */
  reviewProvider?: ReviewProvider;
  /** The clock; tests and simulated days replace it. */
  now?: () => Date;
  random?: () => number;
  size?: number;
};

const sessionNotFound = () => notFound('Deze oefensessie bestaat niet.');
const notInProgress = () => new AppError('conflict', 'Deze oefensessie is al afgerond of gestopt.');

export function toExerciseView(e: Ex, isReview: boolean): ExerciseView {
  const prompt: ExerciseView['prompt'] = {};
  if (e.prompt?.text) prompt.text = e.prompt.text;
  if (e.prompt?.audio) prompt.audio = e.prompt.audio;
  if (e.prompt?.passage) prompt.passage = e.prompt.passage;
  return {
    id: e._id,
    skill: e.skill as Skill,
    type: e.type,
    instruction: e.instruction,
    prompt,
    ...(e.choices?.length ? { choices: [...e.choices] } : {}),
    ...(e.readingAid ? { readingAid: e.readingAid } : {}),
    isReview,
  };
}

type StoredAttempt = SessionDocument['attempts'][number];

function feedbackFor(a: StoredAttempt, e: Ex, explanationsOn: boolean): AttemptFeedback {
  const answers = [...e.answers];
  return {
    exerciseId: a.exerciseId,
    result: a.result as AttemptFeedback['result'],
    points: a.points as AttemptFeedback['points'],
    response: a.response ?? '',
    expected: answers[0] ?? '',
    alsoAcceptable: [...answers.slice(1), ...(e.acceptAlso ?? [])],
    closest: a.closest || answers[0] || '',
    ...(e.skill === 'speaking' && a.result !== 'skipped'
      ? { recognisedText: a.response ?? '' }
      : {}),
    diff: {
      category: (a.diff?.category ?? 'none') as AttemptFeedback['diff']['category'],
      positions: [...(a.diff?.positions ?? [])],
    },
    ...(e.transcript ? { transcript: e.transcript } : {}),
    explanationAvailable: explanationsOn && (a.result === 'incorrect' || a.result === 'almost'),
  };
}

/** The learner's feature switches and recording choice. */
export async function learnerFeatures() {
  const p = (await getOrCreateProfile())!;
  return {
    speech: p.features?.speech === 'on',
    explanations: p.features?.explanations === 'on',
    keepRecordings: p.keepRecordings,
  };
}

export async function loadExercises(ids: string[]): Promise<Map<string, Ex>> {
  const docs = (await Exercise.find({ _id: { $in: ids } }).lean()) as unknown as Ex[];
  const words: Ex[] = await loadRecallExercises(ids);
  return new Map([...docs, ...words].map((d) => [d._id, d]));
}

async function findSession(id: string): Promise<SessionDocument> {
  if (!mongoose.isValidObjectId(id)) throw sessionNotFound();
  const s = await Session.findById(id);
  if (!s) throw sessionNotFound();
  return s;
}

function requireInProgress(s: SessionDocument) {
  if (s.status !== 'in-progress') throw notInProgress();
}

function requireUnanswered(s: SessionDocument, exerciseId: string) {
  if (!s.exerciseIds.includes(exerciseId)) {
    throw invalid('Deze oefening hoort niet bij deze sessie.');
  }
  if (s.attempts.some((a) => a.exerciseId === exerciseId)) {
    throw new AppError('conflict', 'Deze oefening is al beantwoord.');
  }
}

export function createSessionService(deps: SessionServiceDeps) {
  const reviewProvider = deps.reviewProvider ?? deps.review?.dueProvider ?? noReviews;
  const now = deps.now ?? (() => new Date());

  async function view(s: SessionDocument, resumed: boolean): Promise<SessionView> {
    const exercises = await loadExercises(s.exerciseIds);
    const { explanations } = await learnerFeatures();
    const review = new Set(s.reviewExerciseIds);
    return {
      sessionId: s.id as string,
      courseId: s.courseId,
      level: s.level as Level,
      kind: (s.kind as 'chapter' | 'mixed' | undefined) ?? 'mixed',
      chapterId: s.chapterId ?? null,
      exercises: s.exerciseIds
        .filter((id) => exercises.has(id))
        .map((id) => toExerciseView(exercises.get(id)!, review.has(id))),
      attempts: s.attempts
        .filter((a) => exercises.has(a.exerciseId))
        .map((a) => feedbackFor(a, exercises.get(a.exerciseId)!, explanations)),
      ...(resumed ? { resumedAt: s.attempts.length } : {}),
    };
  }

  async function record(
    s: SessionDocument,
    e: Ex,
    attempt: {
      response: string;
      check?: CheckResult;
      skipped?: boolean;
      tries?: number;
      speechConfidence?: number;
    },
  ): Promise<AttemptFeedback> {
    const result = attempt.skipped ? 'skipped' : attempt.check!.result;
    s.attempts.push({
      exerciseId: e._id,
      skill: e.skill,
      response: attempt.response,
      result,
      points: pointsFor(result),
      tries: attempt.tries ?? 1,
      diff: attempt.check?.diff ?? { category: 'none', positions: [] },
      closest: attempt.check?.closest ?? e.answers[0] ?? '',
      ...(attempt.speechConfidence !== undefined
        ? { speechConfidence: attempt.speechConfidence }
        : {}),
      answeredAt: now(),
    });
    s.set(
      'speechTries',
      s.speechTries.filter((t) => t.exerciseId !== e._id),
    );
    await s.save();
    await deps.review?.record({
      courseId: s.courseId,
      kind: e.type === 'recall' ? 'vocabulary' : 'exercise',
      itemId: e._id,
      chapterId: e.chapterId ?? null,
      result,
      at: now(),
    });
    const { explanations } = await learnerFeatures();
    return feedbackFor(s.attempts[s.attempts.length - 1]!, e, explanations);
  }

  /**
   * The next level if the last 5 completed sessions at the learner's current level in this
   * course average ≥ 80% (FR-023) and that level has content; otherwise null.
   */
  async function levelUpFor(s: SessionDocument): Promise<Level | null> {
    const profile = (await getOrCreateProfile())!;
    const current =
      (profile.courses.find((c) => c.courseId === s.courseId)?.currentLevel as Level | null) ??
      (s.level as Level);
    if (current !== s.level) return null;
    const course = await Course.findById(s.courseId, { levels: 1, chapterLevels: 1 }).lean();
    const courseLevels = (course?.levels ?? []) as Level[];
    // Levels with chapters: when every chapter is finished or skipped (002 FR-011).
    if ((course?.chapterLevels as string[] | undefined)?.includes(current)) {
      return chapterLevelUp(current, await levelStatuses(s.courseId, current), courseLevels);
    }
    const recent = await Session.find(
      { courseId: s.courseId, level: s.level, status: 'completed' },
      { score: 1 },
    )
      .sort({ completedAt: -1 })
      .limit(LEVEL_UP_SESSIONS)
      .lean();
    const next = levelUpSuggestion(
      current,
      recent.map((r) => r.score?.overall ?? 0),
    );
    if (!next) return null;
    return courseLevels.includes(next) ? next : null;
  }

  /**
   * What a mixed session may use (002 FR-013, FR-015): exercises of the opened chapters and due
   * words and mistakes from them; the whole level as in 001 when no chapter counts for it.
   */
  async function mixedCandidates(courseId: string, level: Level, levelHasChapters: boolean) {
    const opened = await openedChapters(courseId);
    // Words of chapters opened before cards existed, or added to the content since.
    for (const c of opened) {
      if (!c.vocabularyOpened) continue;
      await deps.review?.addVocabulary({
        courseId,
        chapterId: c.id,
        wordIds: c.wordIds,
        openedAt: c.vocabularyOpened,
      });
    }
    const chapters = mixedChapters(opened, level, levelHasChapters);
    const source = levelHasChapters ? chapters : [];
    const fields = { _id: 1, skill: 1, level: 1, chapterId: 1 };
    const exercises = await Exercise.find(
      source.length ? { courseId, chapterId: { $in: source } } : { courseId, level },
      fields,
    ).lean();
    const pool: PoolItem[] = mixedPool(
      exercises.map((e) => ({
        id: e._id as string,
        skill: e.skill as Skill,
        level: e.level as Level,
        chapterId: e.chapterId ?? null,
      })),
      source,
    );

    const due = await reviewProvider({ courseId });
    const recent = new Set(pool.filter((p) => p.recent).map((p) => p.id));
    const mistakes = await Exercise.find({ _id: { $in: due }, courseId }, fields).lean();
    const words = await loadRecallExercises(due);
    const review: PoolItem[] = [
      ...mistakes
        .filter((e) => {
          if (source.length) return source.includes(e.chapterId ?? '');
          // Review items come from the chosen level or below, never from unopened chapters
          // once the learner has opened one.
          const reachable = !e.chapterId || !opened.length || chapters.includes(e.chapterId);
          return reachable && levelIndex(e.level as Level) <= levelIndex(level);
        })
        .map((e) => ({
          id: e._id as string,
          skill: e.skill as Skill,
          ...(recent.has(e._id as string) ? { recent: true } : {}),
        })),
      ...words
        .filter((w) => chapters.includes(w.chapterId))
        .map((w) => ({
          id: w._id,
          skill: w.skill,
          reviewOnly: true,
          ...(source.slice(0, RECENT_CHAPTERS).includes(w.chapterId) ? { recent: true } : {}),
        })),
    ];
    return { pool: [...pool, ...review], reviewIds: due };
  }

  async function exerciseIn(s: SessionDocument, exerciseId: string): Promise<Ex> {
    requireInProgress(s);
    requireUnanswered(s, exerciseId);
    const e = (await loadExercises([exerciseId])).get(exerciseId);
    if (!e) throw invalid('Deze oefening bestaat niet meer.');
    return e;
  }

  return {
    async start(courseId: string, level: Level): Promise<SessionView> {
      const course = await Course.findById(courseId).lean();
      if (!course) throw notFound('Deze cursus is niet geïnstalleerd.');
      const existing = await Session.findOne({ courseId, status: 'in-progress', chapterId: null });
      if (existing) return view(existing, true);
      if (!(course.levels as string[]).includes(level)) {
        throw invalid(`Voor niveau ${level} is nog geen lesmateriaal.`);
      }

      const size = deps.size;
      const { pool, reviewIds } = await mixedCandidates(
        courseId,
        level,
        (course.chapterLevels as string[] | undefined)?.includes(level) ?? false,
      );
      const picked = selectExercises({
        pool,
        reviewIds,
        ...(size ? { size } : {}),
        ...(deps.random ? { random: deps.random } : {}),
      });
      if (!picked.exerciseIds.length)
        throw invalid(`Voor niveau ${level} is nog geen lesmateriaal.`);
      try {
        const s = await Session.create({
          courseId,
          level,
          kind: 'mixed',
          chapterId: null,
          ...picked,
          startedAt: now(),
        });
        return view(s, false);
      } catch (err) {
        // Another start won the race for the one in-progress session.
        if ((err as { code?: number }).code === 11000) {
          const s = await Session.findOne({ courseId, status: 'in-progress', chapterId: null });
          if (s) return view(s, true);
        }
        throw err;
      }
    },

    async get(id: string): Promise<SessionView> {
      const s = await findSession(id);
      return view(s, s.status === 'in-progress');
    },

    async answer(id: string, exerciseId: string, response: string): Promise<AttemptFeedback> {
      const s = await findSession(id);
      const e = await exerciseIn(s, exerciseId);
      if (e.type === 'speak') throw invalid('Beantwoord deze oefening door te spreken.');
      const check =
        e.type === 'recall'
          ? checkRecall(e, response)
          : checkAnswer(response, [...e.answers], {
              acceptAlso: [...(e.acceptAlso ?? [])],
              mode: checkModeFor(e),
            });
      return record(s, e, { response, check });
    },

    async answerSpeech(id: string, exerciseId: string, wav: Buffer): Promise<AttemptFeedback> {
      const s = await findSession(id);
      const e = await exerciseIn(s, exerciseId);
      if (e.type !== 'speak') throw invalid('Deze oefening is geen spreekoefening.');
      const f = await learnerFeatures();
      if (!f.speech) {
        throw new AppError(
          'feature_unavailable',
          'Spraakherkenning is niet beschikbaar. Je kunt deze oefening overslaan.',
        );
      }
      const course = await Course.findById(s.courseId).lean();
      const rec = await deps.recogniser.transcribe({
        wav,
        language: (course?.speechLanguage as string | undefined) ?? 'es',
        keep: f.keepRecordings,
        hint: e.answers[0],
      });
      const previous = s.speechTries.find((t) => t.exerciseId === exerciseId)?.tries ?? 0;
      const outcome = assessRecognition(
        rec,
        { answers: [...e.answers], acceptAlso: [...(e.acceptAlso ?? [])] },
        previous,
        course?.numberWords as string[][] | undefined,
      );
      if (outcome.kind === 'uncertain') {
        s.set('speechTries', [
          ...s.speechTries.filter((t) => t.exerciseId !== exerciseId),
          { exerciseId, tries: outcome.tries },
        ]);
        await s.save();
        throw new AppError(
          'speech_uncertain',
          'Ik kon je niet goed verstaan. Probeer het nog eens.',
          { triesLeft: outcome.triesLeft },
        );
      }
      return record(s, e, {
        response: outcome.text,
        check: outcome.check,
        tries: outcome.tries,
        speechConfidence: Math.min(1, Math.max(0, outcome.confidence)),
      });
    },

    async skip(id: string, exerciseId: string, reason: SkipReason): Promise<AttemptFeedback> {
      const s = await findSession(id);
      const e = await exerciseIn(s, exerciseId);
      const fits = reason === 'no-audio' ? Boolean(e.prompt?.audio) : e.skill === 'speaking'; // no-microphone, speech-unavailable
      if (!fits) throw invalid('Deze oefening kan om deze reden niet worden overgeslagen.');
      return record(s, e, { response: '', skipped: true });
    },

    async complete(id: string): Promise<SessionSummary> {
      const s = await findSession(id);
      if (s.status === 'abandoned') throw notInProgress();
      let recorded = false;
      if (s.status === 'in-progress') {
        const answered = new Set(s.attempts.map((a) => a.exerciseId));
        if (s.exerciseIds.some((x) => !answered.has(x))) {
          throw new AppError('conflict', 'Nog niet alle oefeningen zijn beantwoord.');
        }
        const attempts = s.attempts.map((a) => ({
          exerciseId: a.exerciseId,
          skill: a.skill as Skill,
          result: a.result as AttemptFeedback['result'],
          points: a.points,
        }));
        s.score = scoreSession(attempts);
        s.reviewAccuracy = reviewAccuracy(attempts, s.reviewExerciseIds);
        s.status = 'completed';
        s.completedAt = now();
        await s.save();
        recorded = true;
      }
      // Record the chapter round first: the chapter level-up rule depends on it (FR-011).
      const chapter =
        s.kind === 'chapter' && s.chapterId
          ? await recordChapterRound({
              courseId: s.courseId,
              chapterId: s.chapterId,
              score: s.score!.overall!,
              at: s.completedAt ?? now(),
              record: recorded,
            })
          : null;
      if (recorded) {
        s.levelUpSuggested = (await levelUpFor(s)) !== null;
        await s.save();
      }
      const next = s.levelUpSuggested ? await levelUpFor(s) : null;
      const score = s.score!;

      return {
        sessionId: s.id as string,
        score: {
          overall: score.overall!,
          perSkill: {
            reading: score.perSkill?.reading ?? null,
            writing: score.perSkill?.writing ?? null,
            listening: score.perSkill?.listening ?? null,
            speaking: score.perSkill?.speaking ?? null,
          },
        },
        reviewAccuracy: s.reviewAccuracy ?? null,
        levelUpSuggested: s.levelUpSuggested,
        ...(next ? { nextLevel: next } : {}),
        ...(chapter ? { chapter } : {}),
      };
    },

    /** Starts (or resumes) a round of a chapter's exercises (002 research C8). */
    async startChapter(chapterId: string): Promise<SessionView> {
      const chapter = await Chapter.findById(chapterId, { courseId: 1, level: 1 }).lean();
      if (!chapter) throw notFound('Dit hoofdstuk bestaat niet.');
      const courseId = chapter.courseId;
      const existing = await Session.findOne({ courseId, chapterId, status: 'in-progress' });
      if (existing) return view(existing, true);
      const earlier = await Session.find(
        { courseId, chapterId, status: 'completed' },
        { 'attempts.exerciseId': 1 },
      ).lean();
      const seen = new Set(earlier.flatMap((e) => e.attempts.map((a) => a.exerciseId)));
      const pool = (await Exercise.find({ chapterId }, { _id: 1, skill: 1 }).lean()).map((p) => ({
        id: p._id as string,
        skill: p.skill as Skill,
      }));
      if (!pool.length) throw invalid('Dit hoofdstuk heeft nog geen oefeningen.');
      const exerciseIds = selectChapterRound({
        pool,
        seen,
        ...(deps.random ? { random: deps.random } : {}),
      });
      try {
        const s = await Session.create({
          courseId,
          level: chapter.level,
          kind: 'chapter',
          chapterId,
          exerciseIds,
          reviewExerciseIds: [],
          startedAt: now(),
        });
        return view(s, false);
      } catch (err) {
        if ((err as { code?: number }).code === 11000) {
          const s = await Session.findOne({ courseId, chapterId, status: 'in-progress' });
          if (s) return view(s, true);
        }
        throw err;
      }
    },

    async abandon(id: string): Promise<void> {
      const s = await findSession(id);
      requireInProgress(s);
      s.status = 'abandoned';
      await s.save();
    },
  };
}

export type SessionService = ReturnType<typeof createSessionService>;
