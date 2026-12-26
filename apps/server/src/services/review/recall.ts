/**
 * Vocabulary recall exercises (002 T043; FR-014, research C9): "Wat is het Spaans voor …?".
 * Generated from the chapter's vocabulary at runtime, checked by the rule-based checker of 001.
 */
import type { Level, VocabularyView } from '@langapp/shared';
import { Chapter } from '../../models/chapter.js';
import { Course } from '../../models/course.js';
import { checkAnswer, normalise, type CheckResult } from '../checker/index.js';

export type RecallWord = Pick<VocabularyView, 'id' | 'term' | 'partOfSpeech' | 'meaning'> & {
  gender?: VocabularyView['gender'] | undefined;
};

/** `<chapterId>.v.<3 digits>`; exercise ids have r, w, l or s there. */
export const isVocabularyId = (id: string) => /\.v\.\d{3}$/.test(id);
export const chapterOfVocabulary = (id: string) => id.replace(/\.v\.\d{3}$/, '');

/**
 * The noun without its article, or null when the article rule does not apply. Only nouns with a
 * gender have an article in the content, so this needs no list of articles per language.
 */
function withoutArticle(word: RecallWord): string | null {
  if (word.partOfSpeech !== 'noun' || !word.gender) return null;
  return normalise(word.term).split(' ').slice(1).join(' ') || null;
}

export function toRecallExercise(
  word: RecallWord,
  chapter: { id: string; courseId: string; level: Level; languageName: string },
) {
  return {
    _id: word.id,
    courseId: chapter.courseId,
    level: chapter.level,
    chapterId: chapter.id,
    skill: 'writing' as const,
    type: 'recall' as const,
    instruction: `Wat is het ${chapter.languageName} voor “${word.meaning}”?`,
    prompt: {},
    answers: [word.term],
    acceptAlso: [],
    grammarTags: [],
    placement: false,
    withoutArticle: withoutArticle(word),
  };
}
export type RecallExercise = ReturnType<typeof toRecallExercise>;

/** As the 001 checker, but a noun without its article is almost right. */
export function checkRecall(
  e: { answers: string[]; withoutArticle?: string | null },
  response: string,
): CheckResult {
  const check = checkAnswer(response, e.answers);
  if (check.result !== 'incorrect' || !e.withoutArticle) return check;
  if (normalise(response) !== normalise(e.withoutArticle)) return check;
  return { ...check, result: 'almost', diff: { category: 'missing-word', positions: [0] } };
}

/** Recall exercises for vocabulary ids; words that are no longer in the content are left out. */
export async function loadRecallExercises(ids: string[]): Promise<RecallExercise[]> {
  const wanted = new Set(ids.filter(isVocabularyId));
  if (!wanted.size) return [];
  const chapters = await Chapter.find(
    { _id: { $in: [...new Set([...wanted].map(chapterOfVocabulary))] } },
    { courseId: 1, level: 1, 'lesson.vocabulary': 1 },
  ).lean();
  const courses = await Course.find(
    { _id: { $in: [...new Set(chapters.map((c) => c.courseId))] } },
    { name: 1 },
  ).lean();
  const names = new Map(courses.map((c) => [c._id as string, c.name]));
  return chapters.flatMap((c) =>
    (c.lesson!.vocabulary as RecallWord[])
      .filter((w) => wanted.has(w.id))
      .map((w) =>
        toRecallExercise(w, {
          id: c._id as string,
          courseId: c.courseId,
          level: c.level as Level,
          languageName: names.get(c.courseId) ?? c.courseId,
        }),
      ),
  );
}
