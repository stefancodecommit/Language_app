/**
 * Placement service (T081; US2, FR-012–FR-015). Items come from exercises marked
 * `placement: true`; the test is saved after every answer so it can be resumed; answers are
 * checked with the same checker and speech services as practice. For a level with chapters the test
 * ends with a chapter probe that finds the starting chapter (002 US4, research C10).
 */
import {
  LEVELS,
  PLACEMENT_MAX_BLOCKS,
  levelIndex,
  type Level,
  type PlacementAnswerResponse,
  type PlacementBlock,
  type PlacementHistory,
  type PlacementResult,
  type PlacementView,
  type Result,
  type Skill,
  type SkipReason,
} from '@langapp/shared';
import { AppError, invalid, notFound } from '../../errors.js';
import { mongoose } from '../../db.js';
import { Chapter } from '../../models/chapter.js';
import { Course } from '../../models/course.js';
import { Exercise } from '../../models/exercise.js';
import { getOrCreateProfile } from '../../models/learner-profile.js';
import { PlacementTest, type PlacementTestDocument } from '../../models/placement-test.js';
import { checkAnswer, checkModeFor, type CheckResult } from '../checker/index.js';
import { pointsFor } from '../scoring/index.js';
import { learnerFeatures, loadExercises, toExerciseView, type Ex } from '../sessions/index.js';
import { orderChapters } from '../chapters/overview.js';
import { startCourseAt } from '../chapters/rounds.js';
import { assessRecognition, type SpeechRecogniser } from '../speech/index.js';
import {
  START_LEVEL,
  mayProbe,
  nextStep,
  pickBlock,
  pickProbe,
  placementPerSkill,
  recommendLevel,
  startingChapter,
  type BlockOutcome,
  type ScoredAttempt,
} from './engine.js';

/** One item never adds more than this to the elapsed time (e.g. a forgotten open window). */
const MAX_ACTIVE_MS_PER_ITEM = 30 * 60 * 1000;

const testNotFound = () => notFound('Deze niveautest bestaat niet.');
const notInProgress = () => new AppError('conflict', 'Deze niveautest is al afgerond of gestopt.');

export type PlacementServiceDeps = { recogniser: SpeechRecogniser; random?: () => number };

type Block = PlacementTestDocument['blocks'][number];

const scored = (a: Block['attempts'][number]): ScoredAttempt => ({
  skill: a.skill as Skill,
  result: a.result as Result,
  points: a.points,
});
const isProbe = (b: Block) => b.kind === 'chapter-probe';

function outcomes(blocks: Block[]): BlockOutcome[] {
  return blocks.map((b) => ({ level: b.level as Level, attempts: b.attempts.map(scored) }));
}
/** The staircase blocks: the chapter probe does not decide the level. */
const levelOutcomes = (t: PlacementTestDocument) => outcomes(t.blocks.filter((b) => !isProbe(b)));

/** The chapters of a level, in order. */
async function chaptersAt(courseId: string, level: Level | undefined): Promise<string[]> {
  if (!level) return [];
  const found = await Chapter.find({ courseId, level }, { number: 1 }).lean();
  return orderChapters(found.map((c) => ({ id: c._id as string, level, number: c.number }))).map(
    (c) => c.id,
  );
}

export function toPlacementResult(t: PlacementTestDocument): PlacementResult {
  return {
    testId: t.id as string,
    recommendedLevel: t.recommendedLevel as Level,
    recommendedChapterId: t.recommendedChapterId ?? null,
    perSkill: {
      reading: t.perSkill?.reading ?? null,
      writing: t.perSkill?.writing ?? null,
      listening: t.perSkill?.listening ?? null,
      speaking: t.perSkill?.speaking ?? null,
    },
    completedAt: t.completedAt!.toISOString(),
    chosenLevel: (t.chosenLevel as Level | null) ?? null,
    chosenChapterId: t.chosenChapterId ?? null,
    elapsedMs: Math.round(t.elapsedMs),
  };
}

async function findTest(id: string): Promise<PlacementTestDocument> {
  if (!mongoose.isValidObjectId(id)) throw testNotFound();
  const t = await PlacementTest.findById(id);
  if (!t) throw testNotFound();
  return t;
}

export function createPlacementService(deps: PlacementServiceDeps) {
  async function blockView(
    t: PlacementTestDocument,
    b: Block,
    index: number,
  ): Promise<PlacementBlock> {
    const exercises = await loadExercises(b.exerciseIds);
    return {
      number: index + 1,
      level: b.level as Level,
      kind: isProbe(b) ? 'chapter-probe' : 'level',
      exercises: b.exerciseIds
        .filter((id) => exercises.has(id))
        .map((id) => toExerciseView(exercises.get(id)!, false)),
    };
  }

  async function view(t: PlacementTestDocument, resumed: boolean): Promise<PlacementView> {
    const current = t.status === 'in-progress' ? t.blocks.at(-1) : undefined;
    return {
      testId: t.id as string,
      courseId: t.courseId,
      status: t.status === 'completed' ? 'completed' : 'in-progress',
      block: current ? await blockView(t, current, t.blocks.length - 1) : null,
      answeredInBlock: current?.attempts.length ?? 0,
      maxBlocks: PLACEMENT_MAX_BLOCKS,
      elapsedMs: Math.round(t.elapsedMs),
      resumed,
      result: t.status === 'completed' ? toPlacementResult(t) : null,
    };
  }

  async function poolAt(courseId: string, level: Level) {
    const items = await Exercise.find(
      { courseId, level, placement: true },
      { _id: 1, skill: 1 },
    ).lean();
    return items.map((p) => ({ id: p._id as string, skill: p.skill as Skill }));
  }

  function usedIds(t: PlacementTestDocument) {
    return new Set(t.blocks.flatMap((b) => b.exerciseIds));
  }

  async function addBlock(t: PlacementTestDocument, level: Level): Promise<boolean> {
    const ids = pickBlock({
      pool: await poolAt(t.courseId, level),
      used: usedIds(t),
      ...(deps.random ? { random: deps.random } : {}),
    });
    if (!ids.length) return false;
    t.blocks.push({ level, exerciseIds: ids, attempts: [] });
    t.currentLevel = level;
    return true;
  }

  /** Adds the chapter probe for the recommended level, if it has one and there is room for it. */
  async function addProbe(t: PlacementTestDocument, level: Level): Promise<boolean> {
    const chapters = await chaptersAt(t.courseId, level);
    if (!mayProbe({ levelBlocks: t.blocks.length, chapters: chapters.length })) return false;
    const items = await Exercise.find(
      { courseId: t.courseId, chapterId: { $in: chapters }, placement: true },
      { skill: 1, chapterId: 1 },
    ).lean();
    const { speech } = await learnerFeatures();
    const ids = pickProbe({
      chapters,
      pool: items.map((e) => ({
        id: e._id as string,
        skill: e.skill as Skill,
        chapterId: e.chapterId!,
      })),
      used: usedIds(t),
      ...(speech ? {} : { avoid: 'speaking' as const }),
      ...(deps.random ? { random: deps.random } : {}),
    });
    if (!ids.length) return false;
    t.blocks.push({ level, kind: 'chapter-probe', exerciseIds: ids, attempts: [] });
    t.currentLevel = level;
    return true;
  }

  /**
   * The starting chapter from the probe; for a chapter without a scored probe question the
   * answers in the level blocks count. Without room for a probe: the level's first chapter.
   */
  async function recommendChapter(t: PlacementTestDocument, level: Level): Promise<string | null> {
    const chapters = await chaptersAt(t.courseId, level);
    const levelBlocks = t.blocks.filter((b) => !isProbe(b));
    if (!mayProbe({ levelBlocks: levelBlocks.length, chapters: chapters.length }))
      return chapters[0] ?? null;
    const exercises = await loadExercises([...usedIds(t)]);
    const evidence = new Map<string, ScoredAttempt[]>();
    const probeFirst = [...t.blocks.filter(isProbe), ...levelBlocks];
    const fromProbe = new Set<string>();
    for (const b of probeFirst) {
      for (const a of b.attempts) {
        const chapterId = exercises.get(a.exerciseId)?.chapterId;
        if (!chapterId || a.result === 'skipped' || (!isProbe(b) && fromProbe.has(chapterId)))
          continue;
        if (isProbe(b)) fromProbe.add(chapterId);
        evidence.set(chapterId, [...(evidence.get(chapterId) ?? []), scored(a)]);
      }
    }
    const nextLevel = await chaptersAt(t.courseId, LEVELS[levelIndex(level) + 1]);
    return startingChapter({ chapters, nextLevel, evidence });
  }

  async function finish(t: PlacementTestDocument, recommended: Level) {
    t.status = 'completed';
    t.recommendedLevel = recommended;
    t.recommendedChapterId = await recommendChapter(t, recommended);
    t.set('perSkill', placementPerSkill(outcomes([...t.blocks])));
    t.completedAt = new Date();
    t.set('speechTries', []);
  }

  async function exerciseInBlock(t: PlacementTestDocument, exerciseId: string): Promise<Ex> {
    if (t.status !== 'in-progress') throw notInProgress();
    const block = t.blocks.at(-1)!;
    if (!block.exerciseIds.includes(exerciseId)) {
      throw invalid('Deze vraag hoort niet bij het huidige blok.');
    }
    if (block.attempts.some((a) => a.exerciseId === exerciseId)) {
      throw new AppError('conflict', 'Deze vraag is al beantwoord.');
    }
    const e = (await Exercise.findById(exerciseId).lean()) as unknown as Ex | null;
    if (!e) throw invalid('Deze vraag bestaat niet meer.');
    return e;
  }

  /** Stores the attempt, advances the staircase when the block is done, saves. */
  async function record(
    t: PlacementTestDocument,
    e: Ex,
    a: {
      response: string;
      check?: CheckResult;
      skipped?: boolean;
      tries?: number;
      activeMs?: number;
    },
  ): Promise<PlacementAnswerResponse> {
    const result: Result = a.skipped ? 'skipped' : a.check!.result;
    const block = t.blocks.at(-1)!;
    block.attempts.push({
      exerciseId: e._id,
      skill: e.skill,
      response: a.response,
      result,
      points: pointsFor(result),
      tries: a.tries ?? 1,
      diff: a.check?.diff ?? { category: 'none', positions: [] },
      closest: a.check?.closest ?? '',
      answeredAt: new Date(),
    });
    t.set(
      'speechTries',
      t.speechTries.filter((x) => x.exerciseId !== e._id),
    );
    t.elapsedMs += Math.min(a.activeMs ?? 0, MAX_ACTIVE_MS_PER_ITEM);

    let next: PlacementAnswerResponse['next'] = { kind: 'same-block' };
    const showBlock = async () => ({
      kind: 'block' as const,
      block: await blockView(t, t.blocks.at(-1)!, t.blocks.length - 1),
    });
    if (block.attempts.length >= block.exerciseIds.length && isProbe(block)) {
      await finish(t, recommendLevel(levelOutcomes(t)));
      next = { kind: 'completed', result: toPlacementResult(t) };
    } else if (block.attempts.length >= block.exerciseIds.length) {
      const used = usedIds(t);
      const remaining = new Map<Level, number>();
      for (const l of LEVELS) {
        remaining.set(l, (await poolAt(t.courseId, l)).filter((p) => !used.has(p.id)).length);
      }
      const step = nextStep(levelOutcomes(t), {
        elapsedMs: t.elapsedMs,
        available: (l) => (remaining.get(l) ?? 0) > 0,
      });
      if (step.kind === 'continue' && (await addBlock(t, step.level))) {
        next = await showBlock();
      } else {
        // Done, or no unused items left at the next level: recommend from what we have.
        const level = recommendLevel(levelOutcomes(t));
        if (await addProbe(t, level)) {
          next = await showBlock();
        } else {
          await finish(t, level);
          next = { kind: 'completed', result: toPlacementResult(t) };
        }
      }
    }
    await t.save();
    return { feedback: { result }, next };
  }

  return {
    async start(courseId: string): Promise<PlacementView> {
      const course = await Course.findById(courseId).lean();
      if (!course) throw notFound('Deze cursus is niet geïnstalleerd.');
      const existing = await PlacementTest.findOne({ courseId, status: 'in-progress' });
      if (existing) return view(existing, true);

      // Start at A2, or the nearest level that has placement items.
      const levels = (course.levels as Level[])
        .slice()
        .sort(
          (a, b) =>
            Math.abs(levelIndex(a) - levelIndex(START_LEVEL)) -
            Math.abs(levelIndex(b) - levelIndex(START_LEVEL)),
        );
      const t = new PlacementTest({ courseId, currentLevel: START_LEVEL });
      let started = false;
      for (const l of levels) if (!started) started = await addBlock(t, l);
      if (!started) throw invalid('Voor deze cursus is nog geen niveautest beschikbaar.');
      try {
        await t.save();
      } catch (err) {
        if ((err as { code?: number }).code === 11000) {
          const other = await PlacementTest.findOne({ courseId, status: 'in-progress' });
          if (other) return view(other, true);
        }
        throw err;
      }
      return view(t, false);
    },

    async get(id: string): Promise<PlacementView> {
      const t = await findTest(id);
      if (t.status === 'abandoned') throw notInProgress();
      return view(t, false);
    },

    async answer(id: string, exerciseId: string, response: string, activeMs?: number) {
      const t = await findTest(id);
      const e = await exerciseInBlock(t, exerciseId);
      if (e.type === 'speak') throw invalid('Beantwoord deze vraag door te spreken.');
      const check = checkAnswer(response, [...e.answers], {
        acceptAlso: [...(e.acceptAlso ?? [])],
        mode: checkModeFor(e),
      });
      return record(t, e, { response, check, ...(activeMs !== undefined ? { activeMs } : {}) });
    },

    async answerSpeech(id: string, exerciseId: string, wav: Buffer, activeMs?: number) {
      const t = await findTest(id);
      const e = await exerciseInBlock(t, exerciseId);
      if (e.type !== 'speak') throw invalid('Deze vraag is geen spreekvraag.');
      const f = await learnerFeatures();
      if (!f.speech) {
        throw new AppError(
          'feature_unavailable',
          'Spraakherkenning is niet beschikbaar. Je kunt deze vraag overslaan.',
        );
      }
      const course = await Course.findById(t.courseId).lean();
      const rec = await deps.recogniser.transcribe({
        wav,
        language: (course?.speechLanguage as string | undefined) ?? 'es',
        keep: f.keepRecordings,
        hint: e.answers[0],
      });
      const previous = t.speechTries.find((x) => x.exerciseId === exerciseId)?.tries ?? 0;
      const outcome = assessRecognition(
        rec,
        { answers: [...e.answers], acceptAlso: [...(e.acceptAlso ?? [])] },
        previous,
        course?.numberWords as string[][] | undefined,
      );
      if (outcome.kind === 'uncertain') {
        t.set('speechTries', [
          ...t.speechTries.filter((x) => x.exerciseId !== exerciseId),
          { exerciseId, tries: outcome.tries },
        ]);
        t.elapsedMs += Math.min(activeMs ?? 0, MAX_ACTIVE_MS_PER_ITEM);
        await t.save();
        throw new AppError(
          'speech_uncertain',
          'Ik kon je niet goed verstaan. Probeer het nog eens.',
          {
            triesLeft: outcome.triesLeft,
          },
        );
      }
      return record(t, e, {
        response: outcome.text,
        check: outcome.check,
        tries: outcome.tries,
        ...(activeMs !== undefined ? { activeMs } : {}),
      });
    },

    async skip(id: string, exerciseId: string, reason: SkipReason, activeMs?: number) {
      const t = await findTest(id);
      const e = await exerciseInBlock(t, exerciseId);
      const fits = reason === 'no-audio' ? Boolean(e.prompt?.audio) : e.skill === 'speaking';
      if (!fits) throw invalid('Deze vraag kan om deze reden niet worden overgeslagen.');
      return record(t, e, {
        response: '',
        skipped: true,
        ...(activeMs !== undefined ? { activeMs } : {}),
      });
    },

    async abandon(id: string): Promise<void> {
      const t = await findTest(id);
      if (t.status !== 'in-progress') throw notInProgress();
      t.status = 'abandoned';
      await t.save();
    },

    /**
     * Accept the recommendation or pick another level (FR-014) and, for a level with chapters, the
     * starting chapter (002 FR-017). Sets the course level; earlier chapters become skipped.
     */
    async choose(id: string, level: Level, chapterId?: string): Promise<PlacementResult> {
      const t = await findTest(id);
      if (t.status !== 'completed') {
        throw new AppError('conflict', 'Rond eerst de niveautest af.');
      }
      const course = await Course.findById(t.courseId).lean();
      if (!course || !(course.levels as string[]).includes(level)) {
        throw invalid(`Voor niveau ${level} is nog geen lesmateriaal.`);
      }
      if (
        chapterId !== undefined &&
        !(await Chapter.exists({ _id: chapterId, courseId: t.courseId, level }))
      ) {
        throw invalid(`Dit hoofdstuk bestaat niet op niveau ${level}.`);
      }
      t.chosenLevel = level;
      t.chosenChapterId = chapterId ?? null;
      await t.save();
      await startCourseAt({
        courseId: t.courseId,
        level,
        chapterId: chapterId ?? null,
        placementId: t._id,
        at: new Date(),
      });
      const profile = (await getOrCreateProfile())!;
      const entry = profile.courses.find((c) => c.courseId === t.courseId);
      if (entry) entry.currentLevel = level;
      else
        profile.courses.push({ courseId: t.courseId, currentLevel: level, startedAt: new Date() });
      profile.activeCourseId = t.courseId;
      await profile.save();
      return toPlacementResult(t);
    },

    async history(courseId: string): Promise<PlacementHistory> {
      if (!(await Course.exists({ _id: courseId })))
        throw notFound('Deze cursus is niet geïnstalleerd.');
      const done = await PlacementTest.find({ courseId, status: 'completed' }).sort({
        completedAt: -1,
      });
      const open = await PlacementTest.findOne({ courseId, status: 'in-progress' });
      const block = open?.blocks.at(-1);
      return {
        results: done.map(toPlacementResult),
        inProgress: open
          ? {
              testId: open.id as string,
              blockNumber: open.blocks.length,
              answeredInBlock: block?.attempts.length ?? 0,
            }
          : null,
      };
    },
  };
}

export type PlacementService = ReturnType<typeof createPlacementService>;
