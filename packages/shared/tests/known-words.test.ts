/** T056 — "only known words" check (002 FR-007, FR-019, research C3). */
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { formatIssue, tokenise, unknownWords, type KnownWordsChapter } from '../src/index.js';
import { validateCourseFolder } from '../src/node.js';

type Over = {
  id?: string;
  words?: { term: string; forms?: string[]; example?: string }[];
  lines?: { speaker?: string; text: string }[];
  glossary?: { word: string; meaning: string }[];
  forms?: string[];
  blocks?: KnownWordsChapter['lesson']['grammar']['blocks'];
  exercises?: Partial<KnownWordsChapter['exercises'][number]>[];
};
const chapter = (o: Over = {}): KnownWordsChapter => {
  const id = o.id ?? 'nl-es.A1.een';
  return {
    id,
    lesson: {
      grammar: { blocks: o.blocks ?? [], forms: o.forms ?? [] },
      vocabulary: (o.words ?? []).map((w, i) => ({
        id: `${id}.v.00${i + 1}`,
        term: w.term,
        forms: w.forms ?? [],
        example: { text: w.example ?? '' },
      })),
      text: { lines: o.lines ?? [], glossary: o.glossary ?? [] },
    },
    exercises: (o.exercises ?? []).map((e, i) => ({
      id: `${id}.w.00${i + 1}`,
      skill: 'writing',
      type: 'translate',
      prompt: {},
      answers: [],
      ...e,
    })),
  };
};
const words = (chapters: KnownWordsChapter[], lexicon: string[] = []) =>
  unknownWords(chapters, lexicon).map((u) => u.word);

describe('tokenise', () => {
  it('splits Spanish text into lower-case words without punctuation or numbers', () => {
    expect(tokenise('¿Qué tal, señor García? ¡Tengo 12 años!')).toEqual([
      'qué',
      'tal',
      'señor',
      'garcía',
      'tengo',
      'años',
    ]);
  });
  it('treats composed and decomposed accents alike, and splits at apostrophes and hyphens', () => {
    expect(tokenise('cafe\u0301')).toEqual(['café']);
    expect(tokenise("l'eau d’or franco-español")).toEqual([
      'l',
      'eau',
      'd',
      'or',
      'franco',
      'español',
    ]);
  });
  it('leaves out word endings such as "-ar" and the gap in a fill-in sentence', () => {
    expect(tokenise('hablar: -ar, -as; yo ___ (hablar)')).toEqual(['hablar', 'yo', 'hablar']);
  });
});

describe('unknownWords', () => {
  it('knows forms and terms of this and earlier chapters, not of later ones', () => {
    const one = chapter({ words: [{ term: 'la casa', forms: ['casa', 'casas'] }] });
    const two = chapter({
      id: 'nl-es.A1.twee',
      words: [{ term: 'grande', forms: ['grande', 'grandes'] }],
      lines: [{ text: 'las casas grandes' }],
    });
    expect(words([one, two], ['las'])).toEqual([]);
    expect(words([two, one], ['las'])).toEqual(['casas']);
  });

  it('knows the grammar forms of this and earlier chapters, not of later ones', () => {
    const uses = { exercises: [{ answers: ['He comido.'] }] };
    const introduces = { ...uses, id: 'nl-es.A2.twee', forms: ['comido'] };
    const later = { ...uses, id: 'nl-es.A2.drie' };
    const found = unknownWords([uses, introduces, later].map(chapter), ['he']);
    expect(found.map((u) => [u.chapterId, u.word])).toEqual([['nl-es.A1.een', 'comido']]);
  });

  it('knows the lexicon and the glossary of the text, but the glossary only in the text', () => {
    const c = chapter({
      lines: [{ text: 'el barco' }],
      glossary: [{ word: 'barco', meaning: 'boot' }],
      exercises: [{ answers: ['el barco'] }],
    });
    expect(unknownWords([c], ['el'])).toEqual([
      { chapterId: 'nl-es.A1.een', itemId: 'nl-es.A1.een.w.001', word: 'barco' },
    ]);
  });

  it('recognises names: speakers and words capitalised inside a sentence', () => {
    const c = chapter({
      lines: [
        { speaker: 'Lucía', text: 'Lucía es de Madrid.' },
        { speaker: 'Ana', text: '¿Eres de Sevilla? Madrid es de Ana.' },
      ],
    });
    expect(words([c], ['es', 'de', 'eres'])).toEqual([]);
    // A capital at the start of a sentence alone does not make a name.
    expect(words([chapter({ lines: [{ text: 'es de Ana. Perro.' }] })], ['es', 'de'])).toEqual([
      'perro',
    ]);
  });

  it('checks examples, marked words in explanations, passages, transcripts and answers', () => {
    const c = chapter({
      words: [{ term: 'sol', example: 'uno' }],
      blocks: [
        { type: 'p', text: 'Nederlandse tekst met {{dos}}.' },
        { type: 'table', head: ['ik', '{{tres}}'], rows: [['jij', '{{cuatro}}']] },
        { type: 'list', items: ['{{cinco}}: vijf'] },
        { type: 'example', target: 'seis', translation: 'zes' },
        { type: 'tip', text: 'Let op {{siete}}' },
      ],
      exercises: [
        {
          skill: 'reading',
          type: 'multiple-choice',
          prompt: { passage: 'ocho', text: 'Wie?' },
          answers: ['de man'],
        },
        {
          skill: 'listening',
          type: 'dictation',
          prompt: {},
          transcript: 'nueve',
          answers: ['nueve'],
        },
        {
          skill: 'writing',
          type: 'text-answer',
          prompt: { text: 'yo ___ diez' },
          answers: ['once'],
        },
        { skill: 'writing', type: 'translate', prompt: { text: 'Nederlands' }, answers: ['doce'] },
      ],
    });
    expect(words([c], ['yo'])).toEqual([
      'dos',
      'tres',
      'cuatro',
      'cinco',
      'seis',
      'siete',
      'uno',
      'ocho',
      'nueve',
      'diez',
      'once',
      'doce',
    ]);
  });

  it('names each unknown word once per chapter, at the first item that uses it', () => {
    const c = chapter({
      lines: [{ text: 'perro' }],
      exercises: [{ answers: ['perro'] }, { answers: ['gato perro'] }],
    });
    expect(unknownWords([c], [])).toEqual([
      { chapterId: 'nl-es.A1.een', itemId: 'lesson.text.lines.0', word: 'perro' },
      { chapterId: 'nl-es.A1.een', itemId: 'nl-es.A1.een.w.002', word: 'gato' },
    ]);
  });
});

describe('course folder warnings and errors (rules 13–14)', () => {
  const FIXTURE = join(import.meta.dirname, '../../../apps/server/tests/fixtures/content-v2');
  const withCourse = (
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- tests edit arbitrary JSON
    change: (c: any) => void,
    test: (dir: string) => void,
    after?: (dir: string) => void,
  ) => {
    const dir = mkdtempSync(join(tmpdir(), 'langapp-known-'));
    try {
      cpSync(FIXTURE, dir, { recursive: true });
      const path = join(dir, 'nl-es/A1/02-familie.json');
      const json = JSON.parse(readFileSync(path, 'utf8'));
      change(json);
      writeFileSync(path, JSON.stringify(json));
      after?.(dir);
      test(dir);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };
  const read = (dir: string) => validateCourseFolder(dir, 'nl-es', { includeConcept: true });

  it('reports an unknown word as a warning with file and item; the chapter stays valid', () =>
    withCourse(
      (c) => (c.exercises[1].answers = ['Mi padre es astronauta.']),
      (dir) => {
        const r = read(dir);
        expect(r.warnings.map(formatIssue)).toEqual([
          'nl-es/A1/02-familie.json › nl-es.A1.familie.w.001 › text: unknown word "astronauta"',
        ]);
        expect(r.course!.unknownWords).toHaveLength(1);
        expect(r.course!.chapters).toHaveLength(2);
      },
    ));

  it('names both a disallowed licence and a missing audio file (W8)', () =>
    withCourse(
      (c) => (c.sources[0].licence = 'CC-BY-NC-4.0'),
      (dir) => {
        const found = read(dir).chapterIssues.map(formatIssue);
        expect(found).toHaveLength(2);
        expect(found[0]).toMatch(/^nl-es\/A1\/02-familie\.json › t1 › sources\.0\.licence: /);
        expect(found[1]).toBe(
          'nl-es/A1/02-familie.json › nl-es.A1.familie.v.002 › audio: file not found',
        );
      },
      (dir) => rmSync(join(dir, 'nl-es/audio/A1/familie/v002.ogg')),
    ));

  it.each(['javascript:alert(1)', 'http://example.org', 'tatoeba'])(
    'refuses %s as the address of a source',
    (url) =>
      withCourse(
        (c) => (c.sources[0].url = url),
        (dir) =>
          expect(read(dir).chapterIssues.map(formatIssue)).toEqual([
            'nl-es/A1/02-familie.json › t1 › sources.0.url: must be an https:// address',
          ]),
      ),
  );

  it('names the word when one of its fields is missing', () =>
    withCourse(
      (c) => delete c.lesson.vocabulary[1].audio,
      (dir) =>
        expect(read(dir).chapterIssues.map(formatIssue)[0]).toMatch(
          /^nl-es\/A1\/02-familie\.json › nl-es\.A1\.familie\.v\.002 › audio: /,
        ),
    ));

  it('reports placeholders that were not filled in as errors', () =>
    withCourse(
      (c) => {
        c.goal = 'TODO: wat kun je na dit hoofdstuk?';
        c.exercises[1].answers = ['TODO'];
        c.lesson.text.lines[0].text = 'Es todo.'; // an ordinary Spanish word
      },
      (dir) =>
        expect(read(dir).chapterIssues.map(formatIssue)).toEqual([
          'nl-es/A1/02-familie.json › goal: placeholder not filled in (TODO)',
          'nl-es/A1/02-familie.json › nl-es.A1.familie.w.001 › answers.0: placeholder not filled in (TODO)',
        ]),
    ));

  it('warns about a chapter below the targets of its level', () =>
    withCourse(
      () => undefined,
      (dir) =>
        expect(read(dir).warnings.map(formatIssue)).toContain(
          'nl-es/A1/02-familie.json › lesson.vocabulary: 3 words, target 30',
        ),
      (dir) =>
        writeFileSync(
          join(dir, 'nl-es/targets.json'),
          JSON.stringify({
            A1: { chapters: 2, wordsPerChapter: 30, exercisesPerChapter: 4, minSkillShare: 0.2 },
          }),
        ),
    ));
});
