/**
 * Writes content/schema.json from the Zod content schema (T016), so content editors get
 * validation and autocompletion. Run: npm run content:schema
 */
import { writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import {
  ChapterFileSchema,
  ExerciseSchema,
  LevelFileSchema,
  ManifestSchema,
  TargetsSchema,
} from '@langapp/shared';

const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(here, '../../content/schema.json');

const chapter = z.toJSONSchema(ChapterFileSchema.omit({ exercises: true }), {
  io: 'input',
}) as { properties: object; required: string[] };

const schema = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  title: 'Taal App course content (formatVersion 1 and 2)',
  description:
    'See specs/001-multilingual-learning-core/contracts/content-format.md and specs/002-course-chapters/contracts/content-format.md. Cross-field rules (ids, types per skill, audio and transcript) are enforced by `npm run content:validate`.',
  $defs: {
    manifest: z.toJSONSchema(ManifestSchema, { io: 'input' }),
    exercise: z.toJSONSchema(ExerciseSchema, { io: 'input' }),
    levelFile: {
      ...z.toJSONSchema(LevelFileSchema.omit({ exercises: true }), { io: 'input' }),
      properties: {
        ...(
          z.toJSONSchema(LevelFileSchema.omit({ exercises: true }), { io: 'input' }) as {
            properties: object;
          }
        ).properties,
        exercises: { type: 'array', items: { $ref: '#/$defs/exercise' } },
      },
      required: ['formatVersion', 'courseId', 'level', 'exercises'],
    },
    chapterFile: {
      ...chapter,
      properties: {
        ...chapter.properties,
        exercises: { type: 'array', items: { $ref: '#/$defs/exercise' } },
      },
      required: [...chapter.required, 'exercises'],
    },
    targets: z.toJSONSchema(TargetsSchema, { io: 'input' }),
  },
};

writeFileSync(out, JSON.stringify(schema, null, 2) + '\n');
console.log(`wrote ${out}`);
