/**
 * Chapter service (002 T021): the chapter view with its lesson and progress, opening lesson parts,
 * and starting a chapter round (through the session service, research C8).
 */
import type { ChapterView, LessonPart, SessionView } from '@langapp/shared';
import { notFound } from '../../errors.js';
import { Chapter } from '../../models/chapter.js';
import { Exercise } from '../../models/exercise.js';
import type { ReviewService } from '../review/index.js';
import type { SessionService } from '../sessions/index.js';
import { getProgress, neighbours, nextStepChapterId, openPart } from './rounds.js';

type StoredVocab = {
  id: string;
  term: string;
  partOfSpeech: ChapterView['lesson']['vocabulary'][number]['partOfSpeech'];
  gender?: 'm' | 'f' | 'mf';
  meaning: string;
  audio: string;
  example: { text: string; translation: string; audio: string };
};
type StoredText = {
  kind: 'dialogue' | 'text';
  title: string;
  audio: string;
  lines: { speaker?: string; text: string; translation: string }[];
  glossary?: { word: string; meaning: string }[];
};

const chapterNotFound = () => notFound('Dit hoofdstuk bestaat niet.');

export function createChapterService(deps: {
  sessions: SessionService;
  /** Spaced repetition: opened vocabulary becomes review items (002 FR-014). */
  review?: ReviewService;
  now?: () => Date;
}) {
  const now = deps.now ?? (() => new Date());

  async function find(chapterId: string) {
    const c = await Chapter.findById(chapterId).lean();
    if (!c) throw chapterNotFound();
    return c;
  }

  return {
    async view(chapterId: string): Promise<ChapterView> {
      const c = await find(chapterId);
      const vocabulary = (c.lesson!.vocabulary as StoredVocab[]).map((v) => ({
        id: v.id,
        term: v.term,
        partOfSpeech: v.partOfSpeech,
        ...(v.gender ? { gender: v.gender } : {}),
        meaning: v.meaning,
        audio: v.audio,
        example: {
          text: v.example.text,
          translation: v.example.translation,
          audio: v.example.audio,
        },
      }));
      const text = c.lesson!.text as StoredText;
      const grammar = c.lesson!.grammar as ChapterView['lesson']['grammar'];
      const { previous, next } = await neighbours(c.courseId, chapterId);
      return {
        id: chapterId,
        courseId: c.courseId,
        level: c.level as ChapterView['level'],
        number: c.number,
        title: c.title,
        goal: c.goal,
        concept: c.concept,
        aiChecked: c.aiChecked,
        lesson: {
          grammar: { title: grammar.title, blocks: grammar.blocks },
          vocabulary,
          text: {
            kind: text.kind,
            title: text.title,
            audio: text.audio,
            lines: text.lines.map((l) => ({
              ...(l.speaker ? { speaker: l.speaker } : {}),
              text: l.text,
              translation: l.translation,
            })),
            glossary: (text.glossary ?? []).map((g) => ({ word: g.word, meaning: g.meaning })),
          },
        },
        exerciseCount: await Exercise.countDocuments({ chapterId }),
        progress: await getProgress(c.courseId, chapterId),
        previousChapterId: previous,
        nextChapterId: next,
        recommendedNext: (await nextStepChapterId(c.courseId)) === chapterId,
      };
    },

    async openPart(chapterId: string, part: LessonPart) {
      const c = await find(chapterId);
      const progress = await openPart(c.courseId, chapterId, part, now());
      if (part === 'vocabulary') {
        await deps.review?.addVocabulary({
          courseId: c.courseId,
          chapterId,
          wordIds: (c.lesson!.vocabulary as StoredVocab[]).map((v) => v.id),
          openedAt: new Date(progress.partsOpened.vocabulary!),
        });
      }
      return progress;
    },

    async startSession(chapterId: string): Promise<SessionView> {
      await find(chapterId);
      return deps.sessions.startChapter(chapterId);
    },
  };
}

export type ChapterService = ReturnType<typeof createChapterService>;
