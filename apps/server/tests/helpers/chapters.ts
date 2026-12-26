/** Imports the format-2 fixture course and answers its chapter exercises (002 tests). */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { SessionView } from '@langapp/shared';
import { importContent } from '../../src/services/content/import.js';
import type { api } from './app.js';

export const FIXTURE_V2 = join(import.meta.dirname, '../fixtures/content-v2');

export async function importChapters() {
  await importContent(FIXTURE_V2, { includeConcept: true });
}

/** exercise id → first accepted answer, from the fixture chapter files. */
export const ANSWERS = new Map<string, string>(
  readdirSync(join(FIXTURE_V2, 'nl-es/A1')).flatMap((f) =>
    (
      JSON.parse(readFileSync(join(FIXTURE_V2, 'nl-es/A1', f), 'utf8')) as {
        exercises: { id: string; answers: string[] }[];
      }
    ).exercises.map((e) => [e.id, e.answers[0]!] as const),
  ),
);

const WAV = Buffer.concat([
  Buffer.from('RIFF'),
  Buffer.alloc(4),
  Buffer.from('WAVE'),
  Buffer.alloc(32000),
]);

/** Answers every exercise of a session right (or wrong) and completes it. */
export async function playRound(app: ReturnType<typeof api>, s: SessionView, right: boolean) {
  for (const ex of s.exercises) {
    if (ex.type === 'speak') {
      if (right) {
        await app
          .post(`/sessions/${s.sessionId}/answers/speech`)
          .field('exerciseId', ex.id)
          .attach('audio', WAV, { filename: 'a.wav', contentType: 'audio/wav' });
      } else {
        await app
          .post(`/sessions/${s.sessionId}/skip`)
          .send({ exerciseId: ex.id, reason: 'no-microphone' });
      }
    } else {
      await app.post(`/sessions/${s.sessionId}/answers`).send({
        exerciseId: ex.id,
        response: right ? (ANSWERS.get(ex.id) ?? TERMS.get(ex.id))! : 'mal',
      });
    }
  }
  return (await app.post(`/sessions/${s.sessionId}/complete`)).body;
}

/** vocabulary id → term, from the fixture chapter files (answers of recall exercises). */
export const TERMS = new Map<string, string>(
  readdirSync(join(FIXTURE_V2, 'nl-es/A1')).flatMap((f) =>
    (
      JSON.parse(readFileSync(join(FIXTURE_V2, 'nl-es/A1', f), 'utf8')) as {
        lesson: { vocabulary: { id: string; term: string }[] };
      }
    ).lesson.vocabulary.map((v) => [v.id, v.term] as const),
  ),
);
