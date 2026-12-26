/** T050 — placement recommends a starting chapter and skips the ones before it (002 US4). */
import { beforeEach, describe, expect, it } from 'vitest';
import {
  CourseOverview,
  PlacementHistory,
  PlacementResult,
  PlacementView,
  type Level,
  type PlacementAnswerResponse,
} from '@langapp/shared';
import { useTestDb } from '../helpers/db.js';
import { api, testApp } from '../helpers/app.js';
import { chapterIdOf, seedChapters, seedCourse, setFeatures } from '../helpers/seed.js';
import { ChapterProgress } from '../../src/models/chapter-progress.js';
import { PlacementTest } from '../../src/models/placement-test.js';

useTestDb();

const ALL = { reading: 3, writing: 3, listening: 3 };
const RIGHT: Record<string, string> = {
  reading: '20',
  writing: 'La casa es grande.',
  listening: 'Me llamo Carlos.',
};
const ch = (level: Level, n: number) => chapterIdOf('nl-es', level, n);
type App = ReturnType<typeof api>;

/** Takes the test; `knows` decides per exercise id. Returns the result and the blocks seen. */
async function takeTest(app: App, knows: (id: string) => boolean) {
  let view = PlacementView.parse((await app.post('/courses/nl-es/placement')).body);
  const blocks = [view.block!];
  for (let guard = 0; guard < 80; guard++) {
    const ex = view.block!.exercises[view.answeredInBlock]!;
    const res = (
      await app
        .post(`/placement/${view.testId}/answers`)
        .send({ exerciseId: ex.id, response: knows(ex.id) ? RIGHT[ex.skill]! : 'ni idea' })
    ).body as PlacementAnswerResponse;
    if (res.next.kind === 'completed')
      return { result: PlacementResult.parse(res.next.result), blocks };
    if (res.next.kind === 'block') {
      blocks.push(res.next.block);
      view = { ...view, block: res.next.block, answeredInBlock: 0 };
    } else view = { ...view, answeredInBlock: view.answeredInBlock + 1 };
  }
  throw new Error('placement did not finish');
}
/** Knows level A1 up to and including chapter `n`; nothing of other levels. */
const upTo = (n: number) => (id: string) =>
  id.startsWith('nl-es.A1.') && Number(/\.c(\d+)\./.exec(id)?.[1]) <= n;

const overview = async (app: App) =>
  CourseOverview.parse((await app.get('/courses/nl-es/chapters')).body);
const statuses = (o: CourseOverview, level: Level = 'A1') =>
  o.levels.find((l) => l.level === level)!.chapters.map((c) => c.status);
const choose = (app: App, testId: string, body: object) =>
  app.post(`/placement/${testId}/choice`).send(body);

describe('placement with chapters', () => {
  let app: App;
  beforeEach(async () => {
    await seedCourse({ placement: true, levels: { A2: ALL, B1: ALL } });
    await seedChapters({ level: 'A1', chapters: 6 });
    await setFeatures({ speech: 'unavailable' });
    app = api(testApp());
  });

  it('ends with one question per chapter and recommends the first missed chapter', async () => {
    const { result, blocks } = await takeTest(app, upTo(4));
    const probe = blocks.at(-1)!;
    expect(probe).toMatchObject({ level: 'A1', kind: 'chapter-probe' });
    expect(blocks.slice(0, -1).every((b) => b.kind === 'level')).toBe(true);
    expect(blocks.length).toBeLessThanOrEqual(8);
    const asked = probe.exercises.map((e) => Number(/\.c(\d+)\./.exec(e.id)![1]));
    expect(asked).toEqual([...asked].sort((a, b) => a - b));
    expect(new Set(asked).size).toBe(asked.length);
    expect(result).toMatchObject({
      recommendedLevel: 'A1',
      recommendedChapterId: ch('A1', 5),
      chosenChapterId: null,
    });
    const history = PlacementHistory.parse((await app.get('/courses/nl-es/placement')).body);
    expect(history.results[0]!.recommendedChapterId).toBe(ch('A1', 5));
  });

  it('starts at chapter 1 when nothing is known, and keeps levels without chapters as in 001', async () => {
    expect((await takeTest(app, () => false)).result).toMatchObject({
      recommendedLevel: 'A1',
      recommendedChapterId: ch('A1', 1),
    });
    const b1 = await takeTest(app, () => true);
    expect(b1.result).toMatchObject({ recommendedLevel: 'B1', recommendedChapterId: null });
    expect(b1.blocks.every((b) => b.kind === 'level')).toBe(true);
  });

  it('recommends the first chapter of the next level when every chapter is known', async () => {
    await seedChapters({ level: 'A2', chapters: 2 });
    // Knows all A1 chapters and nothing of A2.
    expect((await takeTest(app, upTo(6))).result.recommendedChapterId).toBe(ch('A2', 1));
  });

  it('marks earlier chapters as skipped, not finished, and makes the start the next step', async () => {
    await ChapterProgress.create([
      { courseId: 'nl-es', chapterId: ch('A1', 1), status: 'finished', bestScore: 90 },
      {
        courseId: 'nl-es',
        chapterId: ch('A1', 2),
        status: 'in-progress',
        partsOpened: { grammar: new Date() },
      },
    ]);
    const { result } = await takeTest(app, upTo(4));
    const res = await choose(app, result.testId, { level: 'A1', chapterId: ch('A1', 5) });
    expect(res.status).toBe(200);
    expect(PlacementResult.parse(res.body)).toMatchObject({
      chosenLevel: 'A1',
      chosenChapterId: ch('A1', 5),
    });
    const o = await overview(app);
    expect(statuses(o)).toEqual([
      'finished',
      'skipped',
      'skipped',
      'skipped',
      'not-started',
      'not-started',
    ]);
    expect(o.levels[0]!.finished).toBe(1);
    expect(o.nextChapterId).toBe(ch('A1', 5));
    const skipped = await ChapterProgress.find({ status: 'skipped' }).lean();
    expect(skipped.every((p) => String(p.skippedByPlacement) === result.testId)).toBe(true);
    expect((await app.get('/profile')).body.courses[0].currentLevel).toBe('A1');
  });

  it('lets the learner change the starting chapter afterwards', async () => {
    const { result } = await takeTest(app, upTo(4));
    await app.post(`/chapters/${ch('A1', 3)}/parts/text/opened`);
    await choose(app, result.testId, { level: 'A1', chapterId: ch('A1', 5) });
    await choose(app, result.testId, { level: 'A1', chapterId: ch('A1', 2) });
    const o = await overview(app);
    expect(statuses(o)).toEqual([
      'skipped',
      'not-started',
      'in-progress',
      'not-started',
      'not-started',
      'not-started',
    ]);
    expect(o.nextChapterId).toBe(ch('A1', 2));
    expect((await PlacementTest.findById(result.testId).lean())!.chosenChapterId).toBe(ch('A1', 2));
  });

  it('skips the chapters of lower levels when the start is a level without chapters', async () => {
    const { result } = await takeTest(app, () => true);
    expect((await choose(app, result.testId, { level: 'B1' })).status).toBe(200);
    expect(new Set(statuses(await overview(app)))).toEqual(new Set(['skipped']));
  });

  it('rejects unknown chapters and chapters of another level', async () => {
    const { result } = await takeTest(app, () => false);
    for (const body of [
      { level: 'A1', chapterId: 'nl-es.A1.bestaat-niet' },
      { level: 'B1', chapterId: ch('A1', 2) },
    ])
      expect((await choose(app, result.testId, body)).status).toBe(400);
    expect(await ChapterProgress.countDocuments()).toBe(0);
    expect((await PlacementTest.findById(result.testId).lean())!.chosenLevel).toBeNull();
  });

  it('lets a skipped chapter be studied and finished like any other', async () => {
    const { result } = await takeTest(app, upTo(4));
    await choose(app, result.testId, { level: 'A1', chapterId: ch('A1', 5) });
    const id = ch('A1', 2);
    for (const part of ['grammar', 'vocabulary', 'text'])
      await app.post(`/chapters/${id}/parts/${part}/opened`);
    expect(statuses(await overview(app))[1]).toBe('in-progress');
    const s = (await app.post(`/chapters/${id}/sessions`)).body;
    for (const ex of s.exercises)
      await app
        .post(`/sessions/${s.sessionId}/answers`)
        .send({ exerciseId: ex.id, response: RIGHT[ex.skill] });
    await app.post(`/sessions/${s.sessionId}/complete`);
    expect(statuses(await overview(app))[1]).toBe('finished');
  });
});
