/**
 * npm run content:new-chapter -- <level> <slug> [courseId] — creates the next chapter of a level
 * as a concept, with every required part (002 T064, research C12). Texts to write are marked TODO;
 * `content:validate` lists them until they are filled in. Audio is made by `content:audio`.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateManifest } from '@langapp/shared';

type Options = { level: string; slug: string; courseId?: string };

export function createChapter(
  contentDir: string,
  { level, slug, courseId = 'nl-es' }: Options,
): string {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug))
    throw new Error(`"${slug}" is not a valid slug: use lower-case letters, digits and hyphens.`);
  const course = join(contentDir, courseId);
  const manifestPath = join(course, 'manifest.json');
  if (!/^[a-z-]+$/.test(courseId) || !existsSync(manifestPath))
    throw new Error(`Course "${courseId}" not found in ${contentDir}.`);
  const { manifest } = validateManifest(
    JSON.parse(readFileSync(manifestPath, 'utf8')),
    `${courseId}/manifest.json`,
  );
  if (!manifest) throw new Error(`${courseId}/manifest.json has errors: run content:validate.`);
  if (!(manifest.levels as string[]).includes(level))
    throw new Error(`Level "${level}" is not in ${courseId}/manifest.json.`);

  const dir = join(course, level);
  const files = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.json')) : [];
  const existing = files.find((f) => f.replace(/^\d+-/, '') === `${slug}.json`);
  if (existing) throw new Error(`This chapter exists already: ${courseId}/${level}/${existing}`);
  const number = Math.max(0, ...files.map((f) => Number(/^\d+/.exec(f)?.[0] ?? 0))) + 1;

  mkdirSync(dir, { recursive: true });
  const path = join(dir, `${String(number).padStart(2, '0')}-${slug}.json`);
  writeFileSync(path, JSON.stringify(skeleton(courseId, level, slug, number), null, 2) + '\n', {
    flag: 'wx',
  });
  return path;
}

function skeleton(courseId: string, level: string, slug: string, number: number) {
  const id = `${courseId}.${level}.${slug}`;
  const audio = (name: string) => `audio/${level}/${slug}/${name}.ogg`;
  const words = slug.replaceAll('-', ' ');
  return {
    formatVersion: 2,
    id,
    courseId,
    level,
    number,
    title: words[0]!.toUpperCase() + words.slice(1),
    goal: 'TODO',
    cefr: 'TODO',
    curriculum: ['TODO'],
    review: { status: 'concept', aiDrafted: false },
    sources: [],
    lesson: {
      grammar: {
        title: 'TODO',
        blocks: [
          { type: 'p', text: 'TODO' },
          { type: 'example', target: 'TODO', translation: 'TODO', audio: audio('g01') },
        ],
      },
      vocabulary: [
        {
          id: `${id}.v.001`,
          term: 'TODO',
          partOfSpeech: 'other',
          meaning: 'TODO',
          forms: ['TODO'],
          audio: audio('v001'),
          example: { text: 'TODO', translation: 'TODO', audio: audio('v001-ex') },
        },
      ],
      text: {
        kind: 'dialogue',
        title: 'TODO',
        audio: audio('text'),
        lines: [{ speaker: 'TODO', text: 'TODO', translation: 'TODO' }],
        glossary: [],
      },
    },
    exercises: [
      {
        id: `${id}.r.001`,
        skill: 'reading',
        type: 'multiple-choice',
        instruction: 'Lees de tekst en beantwoord de vraag.',
        prompt: { passage: 'TODO', text: 'TODO' },
        choices: ['TODO 1', 'TODO 2', 'TODO 3'],
        answers: ['TODO 1'],
        placement: true,
      },
      {
        id: `${id}.w.001`,
        skill: 'writing',
        type: 'translate',
        instruction: 'TODO',
        prompt: { text: 'TODO' },
        answers: ['TODO'],
        grammarTags: ['TODO'],
      },
      {
        id: `${id}.l.001`,
        skill: 'listening',
        type: 'dictation',
        instruction: 'Luister en schrijf op wat je hoort.',
        prompt: { audio: audio('l001') },
        transcript: 'TODO',
        answers: ['TODO'],
      },
      {
        id: `${id}.s.001`,
        skill: 'speaking',
        type: 'speak',
        instruction: 'TODO',
        prompt: { text: 'TODO', audio: audio('s001') },
        transcript: 'TODO',
        answers: ['TODO'],
      },
    ],
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [level, slug, courseId] = process.argv.slice(2);
  if (!level || !slug) {
    console.error('Usage: npm run content:new-chapter -- <level> <slug> [courseId]');
    process.exit(1);
  }
  const contentDir = resolve(join(fileURLToPath(new URL('.', import.meta.url)), '../../content'));
  try {
    const path = createChapter(contentDir, { level, slug, ...(courseId ? { courseId } : {}) });
    console.log(`Created ${path}\nFill in every TODO, then run:`);
    console.log('  npm run content:audio\n  npm run content:validate');
  } catch (err) {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  }
}
