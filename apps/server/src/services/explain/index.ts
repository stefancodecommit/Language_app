/**
 * Explanation service (T093; US3, FR-016–FR-018). Explains an incorrect or almost-correct attempt
 * with the local model, stores it in data-model.md AnswerAttempt.explanation, and returns a stored
 * explanation instead of generating it again. Respects LearnerProfile.features.explanations.
 */
import type { Skill } from '@langapp/shared';
import { AppError, invalid, notFound } from '../../errors.js';
import { mongoose } from '../../db.js';
import { Course } from '../../models/course.js';
import { Chapter } from '../../models/chapter.js';
import { getOrCreateProfile } from '../../models/learner-profile.js';
import { Session } from '../../models/session.js';
import { loadExercises } from '../sessions/index.js';
import { buildExplanationPrompt } from './prompt.js';
import type { Explainer } from './types.js';
import type { ReviewService } from '../review/index.js';

/** Generation is stopped after this long (SC-003 targets 10 s; this is the hard stop). */
const TIMEOUT_MS = 60_000;

export const unavailable = () =>
  new AppError(
    'feature_unavailable',
    'Uitleg bij fouten is nu niet beschikbaar. Het juiste antwoord staat hierboven; je kunt gewoon verder oefenen.',
  );

export type PreparedExplanation =
  | { kind: 'stored'; text: string }
  | {
      kind: 'generate';
      run: (onDelta: (t: string) => void, signal: AbortSignal) => Promise<string>;
    };

export function createExplanationService(deps: {
  /** The current explainer, or null while the model is not installed. */
  explainer: () => Explainer | null;
  /** Marks the review item as explained (SC-010). */
  review?: ReviewService;
}) {
  return {
    /**
     * Checks everything that can fail before streaming starts (so errors use the normal error
     * envelope), then returns either the stored text or a function that generates it.
     */
    async prepare(sessionId: string, index: number): Promise<PreparedExplanation> {
      if (!mongoose.isValidObjectId(sessionId)) throw notFound('Deze oefensessie bestaat niet.');
      const session = await Session.findById(sessionId);
      if (!session) throw notFound('Deze oefensessie bestaat niet.');
      const attempt = session.attempts[index];
      if (!attempt) throw notFound('Dit antwoord bestaat niet.');
      if (attempt.result !== 'incorrect' && attempt.result !== 'almost') {
        throw invalid('Uitleg is er alleen voor foute of bijna goede antwoorden.');
      }
      const markRead = () =>
        deps.review?.markExplained({ courseId: session.courseId, itemId: attempt.exerciseId });
      if (attempt.explanation?.text) {
        await markRead();
        return { kind: 'stored', text: attempt.explanation.text };
      }

      const profile = (await getOrCreateProfile())!;
      const explainer = deps.explainer();
      if (profile.features?.explanations !== 'on' || !explainer) throw unavailable();

      const e = (await loadExercises([attempt.exerciseId])).get(attempt.exerciseId);
      if (!e) throw notFound('Deze oefening bestaat niet meer.');
      const chapter = e.chapterId
        ? await Chapter.findById(e.chapterId, { 'lesson.grammar.title': 1 }).lean()
        : null;
      const course = await Course.findById(session.courseId).lean();
      const closest = attempt.closest || e.answers[0] || '';
      const words = closest.split(' ');
      const prompt = buildExplanationPrompt({
        courseName: (course?.name as string | undefined) ?? session.courseId,
        skill: e.skill as Skill,
        instruction: e.instruction,
        prompt: { text: e.prompt?.text ?? undefined, passage: e.prompt?.passage ?? undefined },
        expected: e.answers[0] ?? '',
        alsoAcceptable: [...e.answers.slice(1), ...(e.acceptAlso ?? [])],
        response: attempt.response ?? '',
        result: attempt.result,
        diff: {
          category: (attempt.diff?.category ?? 'other') as never,
          words: (attempt.diff?.positions ?? [])
            .map((i) => words[i])
            .filter((w): w is string => !!w),
        },
        grammarTags: [...(e.grammarTags ?? [])],
        chapterGrammar: (chapter?.lesson?.grammar as { title?: string } | undefined)?.title,
      });

      return {
        kind: 'generate',
        run: async (onDelta, signal) => {
          const timeout = AbortSignal.timeout(TIMEOUT_MS);
          const text = await explainer.explain(prompt, onDelta, AbortSignal.any([signal, timeout]));
          if (!text.trim()) throw new Error('empty explanation');
          // Store on the attempt by position; the session may have changed meanwhile.
          await Session.updateOne(
            { _id: sessionId, [`attempts.${index}.exerciseId`]: attempt.exerciseId },
            {
              $set: {
                [`attempts.${index}.explanation`]: {
                  text,
                  model: explainer.modelId,
                  createdAt: new Date(),
                },
              },
            },
          );
          await markRead();
          return text;
        },
      };
    },
  };
}

export type ExplanationService = ReturnType<typeof createExplanationService>;
