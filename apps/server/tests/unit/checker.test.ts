import { describe, it, expect } from 'vitest';
import { checkAnswer, checkModeFor, normalise } from '../../src/services/checker/index.js';

describe('normalise (R6 step 1)', () => {
  it('applies NFC, lower case, trims and collapses spaces', () => {
    expect(normalise('  Buenos   DÍAS '.normalize('NFD'))).toBe('buenos días');
  });
  it('strips ¿¡.,!?;:"\' and typographic quotes', () => {
    expect(normalise('¿Qué tal? ¡Bien, gracias!')).toBe('qué tal bien gracias');
    expect(normalise("“Hola”; «adiós»: 'sí'")).toBe('hola adiós sí');
  });
  it('can drop diacritics', () => {
    expect(normalise('Él está aquí, mañana', { diacritics: false })).toBe('el esta aqui manana');
  });
});

describe('checkAnswer (R6)', () => {
  const answers = ['Soy estudiante.'];

  it('exact match after normalisation → correct', () => {
    const r = checkAnswer('soy estudiante', answers);
    expect(r).toMatchObject({
      result: 'correct',
      expected: 'Soy estudiante.',
      diff: { category: 'none' },
    });
  });

  it('an accepted alternative is correct and reported as such', () => {
    const r = checkAnswer('Yo soy estudiante', answers, { acceptAlso: ['Yo soy estudiante.'] });
    expect(r).toMatchObject({
      result: 'correct',
      expected: 'Soy estudiante.',
      matched: 'Yo soy estudiante.',
    });
  });

  it('a missing diacritic → almost, with the word highlighted', () => {
    const r = checkAnswer('el esta bien', ['Él está bien.']);
    expect(r.result).toBe('almost');
    expect(r.diff).toEqual({ category: 'accent', positions: [0, 1] });
  });

  it('a missing diacritic is almost even in a short answer', () => {
    expect(checkAnswer('si', ['Sí']).result).toBe('almost');
  });

  it('one typo in an answer of ≥ 4 letters → almost', () => {
    const r = checkAnswer('soy estudainte', answers); // transposition
    expect(r.result).toBe('almost');
    expect(r.diff).toEqual({ category: 'typo', positions: [1] });
    expect(checkAnswer('soy estudiantes', answers).result).toBe('almost'); // insertion
    expect(checkAnswer('soy estudiunte', answers).result).toBe('almost'); // substitution
  });

  it('short answers (< 4 letters) are strict about typos', () => {
    expect(checkAnswer('sol', ['sal']).result).toBe('incorrect');
    expect(checkAnswer('yo', ['ya']).result).toBe('incorrect');
  });

  it('two typos → incorrect', () => {
    expect(checkAnswer('soy estudainet', answers).result).toBe('incorrect');
  });

  it('an empty answer is incorrect', () => {
    expect(checkAnswer('   ', answers).result).toBe('incorrect');
  });

  describe('mistake categories for incorrect answers', () => {
    it('missing word', () => {
      expect(checkAnswer('yo estudiante', ['Yo soy estudiante'])).toMatchObject({
        result: 'incorrect',
        diff: { category: 'missing-word', positions: [1] },
      });
    });
    it('extra word', () => {
      expect(checkAnswer('yo soy un estudiante', ['Yo soy estudiante']).diff.category).toBe(
        'extra-word',
      );
    });
    it('wrong word', () => {
      expect(checkAnswer('yo es estudiante', ['Yo soy estudiante'])).toMatchObject({
        result: 'incorrect',
        diff: { category: 'wrong-word', positions: [1] },
      });
    });
    it('word order', () => {
      expect(checkAnswer('estudiante soy yo', ['Yo soy estudiante']).diff.category).toBe(
        'word-order',
      );
    });
    it('compares with the closest accepted answer', () => {
      const r = checkAnswer('yo es estudiante', ['Soy estudiante.'], {
        acceptAlso: ['Yo soy estudiante.'],
      });
      expect(r.diff.category).toBe('wrong-word');
      expect(r.closest).toBe('Yo soy estudiante.');
      expect(r.expected).toBe('Soy estudiante.');
    });
  });

  describe('speech mode', () => {
    it('ignores diacritics and punctuation, so they count as correct', () => {
      expect(
        checkAnswer('buenos dias que tal', ['Buenos días, ¿qué tal?'], { mode: 'speech' }).result,
      ).toBe('correct');
    });
    it('still marks one wrong letter in a long word as almost', () => {
      expect(
        checkAnswer('buenos dias que tol', ['Buenos días, ¿qué tal?'], { mode: 'speech' }).result,
      ).toBe('almost');
    });
  });

  describe('fill-in mode', () => {
    const fill = (response: string, answer: string) =>
      checkAnswer(response, [answer], { mode: 'fill-in' }).result;
    it('a wrong form that differs by one letter is incorrect', () => {
      expect(fill('gusta', 'gustan')).toBe('incorrect');
      expect(fill('trabaja', 'trabajan')).toBe('incorrect');
      expect(fill('Esta', 'Estas')).toBe('incorrect');
    });
    it('still ignores case and accepts a missing accent as almost', () => {
      expect(fill('cruza', 'Cruza')).toBe('correct');
      expect(fill('estan', 'están')).toBe('almost');
    });
    it('is used for writing exercises with a short answer only', () => {
      expect(checkModeFor({ type: 'text-answer', skill: 'writing' })).toBe('fill-in');
      expect(checkModeFor({ type: 'text-answer', skill: 'reading' })).toBe('text');
      expect(checkModeFor({ type: 'translate', skill: 'writing' })).toBe('text');
      expect(checkModeFor({ type: 'multiple-choice', skill: 'reading' })).toBe('choice');
    });
  });

  describe('choice mode', () => {
    it('only accepts the exact choice', () => {
      expect(checkAnswer('3:30', ['3:30'], { mode: 'choice' }).result).toBe('correct');
      expect(checkAnswer('3:15', ['3:30'], { mode: 'choice' }).result).toBe('incorrect');
    });
  });
});
