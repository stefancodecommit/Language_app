/**
 * "Only known words" check (002 T062; FR-007, FR-019, research C3): lists the target-language
 * words of a chapter that the learner has not met yet. A word is known when it is in the lexicon,
 * in the vocabulary (term or forms) or grammar forms of this or an earlier chapter, a name, or — for the text —
 * explained in the glossary. A pure function; the folder validator reports the result as warnings.
 */
import type { ExerciseType, Skill } from '../enums.js';
import type { LessonBlock } from './schema.js';

export type KnownWordsChapter = {
  id: string;
  lesson: {
    grammar: { blocks: LessonBlock[]; forms?: string[] };
    vocabulary: { id: string; term: string; forms: string[]; example: { text: string } }[];
    text: {
      lines: { speaker?: string | undefined; text: string }[];
      glossary: { word: string; meaning: string }[];
    };
  };
  exercises: {
    id: string;
    skill: Skill;
    type: ExerciseType;
    prompt: { text?: string | undefined; passage?: string | undefined };
    transcript?: string | undefined;
    answers: string[];
  }[];
};
export type UnknownWord = { chapterId: string; itemId: string; word: string };

const WORD = /[\p{L}\p{M}]+/gu;
const SENTENCE_END = /[.?!…:;\n]/;

type Token = { word: string; name: boolean };

/** Words of a text in reading order; `name` marks a capital that does not start a sentence. */
function scan(text: string): Token[] {
  const s = text.normalize('NFC');
  const tokens: Token[] = [];
  for (const m of s.matchAll(WORD)) {
    const before = s.slice(0, m.index);
    // "-ar" is an ending in an explanation, not a word; "franco-español" is two words.
    if (/(^|[^\p{L}\p{M}])[-‐–]$/u.test(before)) continue;
    const previous = before.replace(/[^\p{L}\p{M}\p{N}.?!…:;\n]+$/u, '').at(-1);
    const inSentence = previous !== undefined && !SENTENCE_END.test(previous);
    tokens.push({ word: m[0].toLowerCase(), name: inSentence && /^\p{Lu}/u.test(m[0]) });
  }
  return tokens;
}

/** Lower-case words without punctuation or numbers, split at apostrophes and hyphens. */
export const tokenise = (text: string): string[] => scan(text).map((t) => t.word);

const marked = (text: string) => [...text.matchAll(/\{\{(.+?)\}\}/g)].map((m) => m[1]!);

function blockTexts(b: LessonBlock): string[] {
  switch (b.type) {
    case 'example':
      return [b.target];
    case 'list':
      return b.items.flatMap(marked);
    case 'table':
      return [...b.head, ...b.rows.flat()].flatMap(marked);
    default:
      return marked(b.text);
  }
}

type Item = { itemId: string; text: string; inLessonText?: boolean };

/** Every target-language text of a chapter. Choices are left out: they are often Dutch. */
function items(c: KnownWordsChapter): Item[] {
  const { grammar, vocabulary, text } = c.lesson;
  return [
    ...grammar.blocks.flatMap((b, i) =>
      blockTexts(b).map((t) => ({ itemId: `lesson.grammar.blocks.${i}`, text: t })),
    ),
    ...vocabulary.map((v) => ({ itemId: v.id, text: v.example.text })),
    ...text.lines.map((l, i) => ({
      itemId: `lesson.text.lines.${i}`,
      text: l.text,
      inLessonText: true,
    })),
    ...c.exercises.flatMap((e) =>
      [
        e.prompt.passage,
        // Only fill-in sentences are in the target language; other prompts are Dutch.
        e.skill === 'writing' && e.type === 'text-answer' ? e.prompt.text : undefined,
        e.transcript,
        ...(e.type === 'multiple-choice' ? [] : e.answers),
      ]
        .filter((t) => t !== undefined)
        .map((t) => ({ itemId: e.id, text: t })),
    ),
  ];
}

/** Unknown words per chapter, each once, at its first item. `chapters` must be in learning order. */
export function unknownWords(chapters: KnownWordsChapter[], lexicon: string[]): UnknownWord[] {
  const known = new Set(lexicon.flatMap(tokenise));
  const out: UnknownWord[] = [];
  for (const c of chapters) {
    for (const v of c.lesson.vocabulary)
      for (const w of [v.term, ...v.forms].flatMap(tokenise)) known.add(w);
    for (const w of (c.lesson.grammar.forms ?? []).flatMap(tokenise)) known.add(w);
    const all = items(c);
    for (const l of c.lesson.text.lines) for (const w of tokenise(l.speaker ?? '')) known.add(w);
    for (const i of all) for (const t of scan(i.text)) if (t.name) known.add(t.word);

    const glossary = new Set(c.lesson.text.glossary.flatMap((g) => tokenise(g.word)));
    const reported = new Set<string>();
    for (const { itemId, text, inLessonText } of all) {
      for (const word of tokenise(text)) {
        if (known.has(word) || reported.has(word)) continue;
        if (inLessonText && glossary.has(word)) continue;
        reported.add(word);
        out.push({ chapterId: c.id, itemId, word });
      }
    }
  }
  return out;
}
