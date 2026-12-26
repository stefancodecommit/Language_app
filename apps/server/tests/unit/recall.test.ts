/** T038 — vocabulary items as recall exercises (002 FR-014, research C9). */
import { describe, expect, it } from 'vitest';
import { ExerciseView } from '@langapp/shared';
import {
  checkRecall,
  isVocabularyId,
  toRecallExercise,
  type RecallWord,
} from '../../src/services/review/recall.js';
import { toExerciseView } from '../../src/services/sessions/index.js';

const familia: RecallWord = {
  id: 'nl-es.A1.familie.v.001',
  term: 'la familia',
  partOfSpeech: 'noun',
  gender: 'f',
  meaning: 'de familie',
};
const chapter = {
  id: 'nl-es.A1.familie',
  courseId: 'nl-es',
  level: 'A1' as const,
  languageName: 'Spaans',
};
const ex = (w: Partial<RecallWord> = {}) => toRecallExercise({ ...familia, ...w }, chapter);
const result = (response: string, w: Partial<RecallWord> = {}) =>
  checkRecall(ex(w), response).result;

describe('recall exercises', () => {
  it('asks for the word and never shows the answer', () => {
    const view = ExerciseView.parse(toExerciseView(ex(), true));
    expect(view).toEqual({
      id: 'nl-es.A1.familie.v.001',
      skill: 'writing',
      type: 'recall',
      instruction: 'Wat is het Spaans voor “de familie”?',
      prompt: {},
      isReview: true,
    });
    expect(JSON.stringify(view)).not.toContain('la familia');
  });

  it('accepts the full term, ignoring case and punctuation', () => {
    expect(result('la familia')).toBe('correct');
    expect(result('La familia.')).toBe('correct');
    expect(result('que tal', { term: '¿qué tal?', partOfSpeech: 'phrase' })).toBe('almost');
    expect(result('qué tal', { term: '¿qué tal?', partOfSpeech: 'phrase' })).toBe('correct');
  });

  it('calls a noun without its article almost right and points at the article', () => {
    expect(checkRecall(ex(), 'familia')).toMatchObject({
      result: 'almost',
      closest: 'la familia',
      diff: { category: 'missing-word', positions: [0] },
    });
  });

  it('applies the article rule to nouns only', () => {
    const phrase = { term: 'buenos días', partOfSpeech: 'phrase' as const, gender: undefined };
    expect(result('días', phrase)).toBe('incorrect');
  });

  it('rejects other answers, including the wrong article', () => {
    for (const wrong of ['el familia', 'la madre', 'madre', 'la', ''])
      expect(result(wrong)).toBe('incorrect');
  });

  it('recognises vocabulary ids', () => {
    expect(isVocabularyId('nl-es.A1.familie.v.001')).toBe(true);
    expect(isVocabularyId('nl-es.A1.familie.w.001')).toBe(false);
    expect(isVocabularyId('nl-es.B1.w.0001')).toBe(false);
  });
});
