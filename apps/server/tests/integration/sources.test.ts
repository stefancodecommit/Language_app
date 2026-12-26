/** T060 — sources and licences of a course and of the app itself (002 FR-024, research C6). */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { CourseSources } from '@langapp/shared';
import { useTestDb } from '../helpers/db.js';
import { api, testApp } from '../helpers/app.js';
import { importChapters } from '../helpers/chapters.js';
import { Chapter } from '../../src/models/chapter.js';
import licences from '../../src/config/licences.json' with { type: 'json' };
import models from '../../src/config/models.json' with { type: 'json' };

useTestDb();
const app = api(testApp());
const KENNIS = 'nl-es.A1.kennismaken';
const FAMILIE = 'nl-es.A1.familie';

describe('GET /courses/:courseId/sources', () => {
  beforeEach(importChapters);

  it('lists each content source once, with licence and the chapters that use it', async () => {
    const tatoeba = {
      name: 'Tatoeba',
      url: 'https://tatoeba.org/nl/sentences/show/1',
      licence: 'CC-BY-2.0-FR',
    };
    const book = {
      name: 'Boek',
      author: 'A. Schrijver',
      url: 'https://example.org/boek',
      licence: 'CC-BY-4.0',
    };
    await Chapter.updateOne(
      { _id: KENNIS },
      {
        $set: {
          sources: [
            { id: 'x', ...tatoeba },
            { id: 'b', ...book },
          ],
        },
      },
    );
    const res = await app.get('/courses/nl-es/sources');
    expect(res.status).toBe(200);
    expect(CourseSources.parse(res.body).content).toEqual([
      { ...book, chapters: [KENNIS] },
      { ...tatoeba, chapters: [KENNIS, FAMILIE] },
    ]);
  });

  it('lists software, voices and models with their licences', async () => {
    const { software } = CourseSources.parse((await app.get('/courses/nl-es/sources')).body);
    const names = (kind: string) => software.filter((s) => s.kind === kind).map((s) => s.name);
    expect(names('software')).toEqual(
      expect.arrayContaining(['Electron', 'MongoDB', 'whisper.cpp', 'React']),
    );
    expect(names('model')).toHaveLength(2);
    expect(names('voice').length).toBeGreaterThanOrEqual(2);
  });

  it('gives 404 for an unknown course', async () => {
    expect((await app.get('/courses/nl-pt/sources')).status).toBe(404);
    expect((await app.get('/courses/x/sources')).status).toBe(404);
  });
});

describe('licences.json', () => {
  it('has every voice of the course content, with the same licence', () => {
    const path = join(import.meta.dirname, '../../../../content/nl-es/voices.json');
    expect(existsSync(path)).toBe(true);
    const { voices } = JSON.parse(readFileSync(path, 'utf8')) as {
      voices: Record<string, { piper: string; licence: string; url: string }>;
    };
    for (const v of Object.values(voices)) {
      const listed = licences.find((l) => l.kind === 'voice' && l.name.includes(v.piper));
      expect(listed, v.piper).toMatchObject({ licence: v.licence, url: v.url });
    }
  });

  it('has a model for each purpose the app downloads', () => {
    const purposes = new Set(models.models.map((m) => m.purpose));
    expect(licences.filter((l) => l.kind === 'model')).toHaveLength(purposes.size);
  });
});
