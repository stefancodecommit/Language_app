/** Seeds a course and exercises directly into the test database. */
import { SKILL_CODE, type Level, type Skill } from '@langapp/shared';
import { Chapter } from '../../src/models/chapter.js';
import { Course } from '../../src/models/course.js';
import { Exercise } from '../../src/models/exercise.js';
import { LearnerProfile } from '../../src/models/learner-profile.js';

const make = (courseId: string, level: Level, skill: Skill, n: number) => {
  const id = `${courseId}.${level}.${SKILL_CODE[skill]}.${String(n).padStart(4, '0')}`;
  const audio = `audio/${level}/${id}.ogg`;
  switch (skill) {
    case 'reading':
      return {
        _id: id,
        courseId,
        level,
        skill,
        type: 'multiple-choice',
        instruction: 'Lees en kies.',
        prompt: { passage: 'Tengo veinte años.', text: 'Hoe oud?' },
        choices: ['20', '12', '30'],
        answers: ['20'],
        grammarTags: ['numbers'],
      };
    case 'writing':
      return {
        _id: id,
        courseId,
        level,
        skill,
        type: 'translate',
        instruction: 'Vertaal naar het Spaans.',
        prompt: { text: 'Het huis is groot.' },
        answers: ['La casa es grande.'],
        acceptAlso: ['La casa es muy grande.'],
        grammarTags: ['ser'],
      };
    case 'listening':
      return {
        _id: id,
        courseId,
        level,
        skill,
        type: 'dictation',
        instruction: 'Schrijf op wat je hoort.',
        prompt: { audio },
        answers: ['Me llamo Carlos.'],
        transcript: 'Me llamo Carlos.',
      };
    case 'speaking':
      return {
        _id: id,
        courseId,
        level,
        skill,
        type: 'speak',
        instruction: 'Zeg in het Spaans: Goedemorgen.',
        prompt: { text: 'Goedemorgen.', audio },
        answers: ['Buenos días.'],
        acceptAlso: ['Buen día.'],
        transcript: 'Buenos días.',
      };
  }
};

export async function seedCourse(
  opts: {
    courseId?: string;
    levels?: Partial<Record<Level, Partial<Record<Skill, number>>>>;
    /** Mark every exercise as usable in placement tests. */
    placement?: boolean;
  } = {},
) {
  const courseId = opts.courseId ?? 'nl-es';
  const levels = opts.levels ?? { A1: { reading: 5, writing: 5, listening: 5, speaking: 5 } };
  await Course.create({
    _id: courseId,
    name: 'Spaans',
    sourceLang: 'nl',
    targetLang: courseId.split('-')[1],
    levels: Object.keys(levels) as Level[],
    contentVersion: 'test',
    speechLanguage: courseId.split('-')[1],
  });
  const docs = Object.entries(levels).flatMap(([level, counts]) =>
    Object.entries(counts).flatMap(([skill, n]) =>
      Array.from({ length: n }, (_, i) => make(courseId, level as Level, skill as Skill, i + 1)),
    ),
  );
  await Exercise.insertMany(docs.map((d) => ({ ...d, placement: opts.placement ?? false })));
  return { courseId, exercises: docs };
}

export async function setFeatures(features: { speech?: string; explanations?: string }) {
  await LearnerProfile.updateOne(
    { _id: 'me' },
    {
      $set: {
        'features.speech': features.speech ?? 'unavailable',
        'features.explanations': features.explanations ?? 'unavailable',
      },
    },
    { upsert: true },
  );
}

export const chapterIdOf = (courseId: string, level: Level, n: number) =>
  `${courseId}.${level}.c${n}`;

/**
 * Seeds numbered chapters with placement items (reading, writing, listening) at a level of an
 * existing course; answers are the same as in `seedCourse`.
 */
export async function seedChapters(opts: {
  courseId?: string;
  level: Level;
  chapters: number;
  perSkill?: number;
}) {
  const courseId = opts.courseId ?? 'nl-es';
  const { level } = opts;
  await Course.updateOne(
    { _id: courseId },
    { $addToSet: { levels: level, chapterLevels: level }, $set: { formatVersion: 2 } },
  );
  await Exercise.deleteMany({ courseId, level, chapterId: null });
  for (let n = 1; n <= opts.chapters; n++) {
    const id = chapterIdOf(courseId, level, n);
    await Chapter.create({
      _id: id,
      courseId,
      level,
      number: n,
      title: `Hoofdstuk ${n}`,
      goal: 'Doel',
      cefr: level,
      review: { status: 'reviewed' },
      lesson: {
        grammar: { title: 'Grammatica', blocks: [] },
        vocabulary: [],
        text: { kind: 'text', title: 'Tekst', audio: 'a.ogg', lines: [] },
      },
      concept: false,
    });
    await Exercise.insertMany(
      (['reading', 'writing', 'listening'] as const).flatMap((skill) =>
        Array.from({ length: opts.perSkill ?? 2 }, (_, i) => ({
          ...make(courseId, level, skill, i + 1),
          _id: `${id}.${SKILL_CODE[skill]}.00${i + 1}`,
          chapterId: id,
          placement: true,
        })),
      ),
    );
  }
}
