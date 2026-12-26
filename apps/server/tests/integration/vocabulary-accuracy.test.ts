/** T041 — first-review accuracy of chapter words (002 SC-004, data-model.md "Derived views"). */
import { beforeEach, describe, expect, it } from 'vitest';
import { CourseProgress } from '@langapp/shared';
import { useTestDb } from '../helpers/db.js';
import { testClock, wiredApp } from '../helpers/services.js';
import { importChapters } from '../helpers/chapters.js';

useTestDb();

const KENNIS = 'nl-es.A1.kennismaken';
const FAMILIE = 'nl-es.A1.familie';

describe('vocabulary first-review accuracy', () => {
  beforeEach(importChapters);

  it('counts only the first review of each word, per course and per chapter', async () => {
    const clock = testClock();
    const { app, review } = wiredApp(clock);
    const progress = async () =>
      CourseProgress.parse((await app.get('/courses/nl-es/progress')).body);
    const answer = (chapterId: string, n: number, result: 'correct' | 'almost' | 'incorrect') =>
      review.record({
        courseId: 'nl-es',
        kind: 'vocabulary',
        itemId: `${chapterId}.v.00${n}`,
        chapterId,
        result,
      });

    expect(await progress()).toMatchObject({
      vocabularyFirstReviewAccuracy: null,
      vocabularyByChapter: [],
    });
    await app.post(`/chapters/${KENNIS}/parts/vocabulary/opened`);
    await app.post(`/chapters/${FAMILIE}/parts/vocabulary/opened`);
    expect((await progress()).vocabularyFirstReviewAccuracy).toBeNull(); // no reviews yet

    clock.advanceDays(1);
    await answer(KENNIS, 1, 'correct');
    await answer(KENNIS, 2, 'incorrect');
    await answer(FAMILIE, 1, 'correct');
    await answer(FAMILIE, 2, 'almost');
    await answer(FAMILIE, 3, 'correct');
    // A mistake in an exercise is not a word.
    await review.record({ courseId: 'nl-es', itemId: `${KENNIS}.w.001`, result: 'incorrect' });
    clock.advanceDays(3);
    // Later reviews change nothing.
    await answer(KENNIS, 1, 'incorrect');
    await answer(KENNIS, 2, 'correct');

    expect(await progress()).toMatchObject({
      vocabularyFirstReviewAccuracy: 60,
      vocabularyByChapter: [
        { chapterId: KENNIS, number: 1, title: 'Kennismaken', accuracy: 50 },
        { chapterId: FAMILIE, number: 2, title: 'Familie', accuracy: 67 },
      ],
    });
  });
});
