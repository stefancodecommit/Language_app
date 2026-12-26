/** T103 — progress overview, level-up prompt and the review mark. */
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import type {
  CourseProgress,
  CourseSummary,
  LearnerProfileView,
  PlacementHistory,
  SessionView,
} from '@langapp/shared';
import { fakeApi, renderRoute } from './utils.js';

const profile = (over: Partial<LearnerProfileView> = {}): LearnerProfileView => ({
  uiLanguage: 'nl',
  activeCourseId: 'nl-es',
  courses: [{ courseId: 'nl-es', currentLevel: 'A1', startedAt: '2026-12-01T00:00:00.000Z' }],
  keepRecordings: false,
  setupSeen: true,
  features: { explanations: 'on', speech: 'on' },
  createdAt: '2026-12-01T00:00:00.000Z',
  ...over,
});
const courses: CourseSummary[] = [
  { id: 'nl-es', name: 'Spaans', levels: ['A1', 'A2'], scriptDirection: 'ltr' },
];
const progress: CourseProgress = {
  courseId: 'nl-es',
  currentLevel: 'A1',
  sessions: [
    { sessionId: 's1', completedAt: '2026-12-01T10:00:00.000Z', level: 'A1', overall: 40 },
    { sessionId: 's2', completedAt: '2026-12-03T10:00:00.000Z', level: 'A1', overall: 75 },
    { sessionId: 's3', completedAt: '2026-12-05T10:00:00.000Z', level: 'A1', overall: 100 },
  ],
  perSkill: { reading: 90, writing: 55, listening: 80, speaking: null },
  weakTags: [
    { tag: 'ser-estar', attempts: 6, errorRate: 50 },
    { tag: 'gender-agreement', attempts: 4, errorRate: 25 },
  ],
  dueReviews: 3,
  reviewItems: 7,
  reviewAccuracy: 80,
  explainedReviewAccuracy: 75,
  vocabularyFirstReviewAccuracy: 82,
  vocabularyByChapter: [
    { chapterId: 'nl-es.A1.kennismaken', number: 1, title: 'Kennismaken', accuracy: 90 },
    { chapterId: 'nl-es.A1.familie', number: 2, title: 'Familie', accuracy: 74 },
  ],
};
const placement: PlacementHistory = {
  results: [
    {
      testId: 't1',
      recommendedLevel: 'A2',
      perSkill: { reading: 80, writing: 60, listening: 70, speaking: null },
      completedAt: '2026-11-30T10:00:00.000Z',
      chosenLevel: 'A1',
      recommendedChapterId: null,
      chosenChapterId: null,
      elapsedMs: 600000,
    },
  ],
  inProgress: null,
};

describe('progress screen', () => {
  it('shows level, score trend with a table, skills, weak tags, reviews and placements', async () => {
    const { client } = fakeApi({
      'GET /profile': () => profile(),
      'GET /courses': () => courses,
      'GET /courses/nl-es/progress': () => progress,
      'GET /courses/nl-es/placement': () => placement,
    });
    const { container } = renderRoute('/progress', client);
    expect(await screen.findByText('Huidig niveau: A1 – Beginner')).toBeInTheDocument();

    const chart = screen.getByRole('img', { name: /Totaalscore van 3 sessies/ });
    expect(chart).toHaveAccessibleName(/van 40% naar 100%/);
    const table = screen.getByRole('table', { name: 'Scores per sessie' });
    const rows = within(table).getAllByRole('row');
    expect(rows).toHaveLength(4);
    expect(within(rows[3]!).getByText('100%')).toBeInTheDocument();

    expect(screen.getByRole('meter', { name: 'Schrijven' })).toHaveAttribute('aria-valuenow', '55');
    const weak = screen.getByRole('region', { name: 'Hier gaat het nog vaak mis' });
    expect(within(weak).getAllByRole('listitem')[0]).toHaveTextContent(
      'ser / estar: 50% fout (6 keer)',
    );
    expect(screen.getByText(/3 oefeningen staan klaar om te herhalen/)).toBeInTheDocument();
    expect(screen.getByText(/Herhalingen goed beantwoord: 80%/)).toBeInTheDocument();
    expect(screen.getByText('Woorden bij de eerste herhaling goed: 82%')).toBeInTheDocument();
    expect(screen.getByText('Hoofdstuk 2: Familie: 74%')).toBeInTheDocument();
    const placements = screen.getByRole('region', { name: 'Niveautests' });
    expect(within(placements).getByText(/aanbevolen A2, gekozen A1/)).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it('says so when nothing has been practised yet', async () => {
    const { client } = fakeApi({
      'GET /profile': () => profile({ courses: [], activeCourseId: null }),
      'GET /courses': () => courses,
      'GET /courses/nl-es/progress': () => ({
        ...progress,
        currentLevel: null,
        sessions: [],
        perSkill: { reading: null, writing: null, listening: null, speaking: null },
        weakTags: [],
        dueReviews: 0,
        reviewItems: 0,
        reviewAccuracy: null,
        explainedReviewAccuracy: null,
        vocabularyFirstReviewAccuracy: null,
        vocabularyByChapter: [],
      }),
      'GET /courses/nl-es/placement': () => ({ results: [], inProgress: null }),
    });
    renderRoute('/progress', client);
    expect(
      await screen.findByText(/Je hebt nog geen oefensessie afgerond in Spaans/),
    ).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.queryByText(/Woorden bij de eerste herhaling/)).not.toBeInTheDocument();
  });
});

describe('level-up prompt', () => {
  const session: SessionView = {
    sessionId: 's9',
    courseId: 'nl-es',
    level: 'A1',
    exercises: [],
    attempts: [],
  };
  it('offers the next level accessibly and changes it on request', async () => {
    const user = userEvent.setup();
    const { client, calls } = fakeApi({
      'GET /sessions/s9': () => session,
      'GET /profile': () => profile(),
      'POST /sessions/s9/complete': () => ({
        sessionId: 's9',
        score: {
          overall: 90,
          perSkill: { reading: 90, writing: 90, listening: 90, speaking: null },
        },
        reviewAccuracy: null,
        levelUpSuggested: true,
        nextLevel: 'A2',
      }),
      'PUT /profile/courses/nl-es/level': () =>
        profile({
          courses: [
            { courseId: 'nl-es', currentLevel: 'A2', startedAt: '2026-12-01T00:00:00.000Z' },
          ],
        }),
    });
    const { container } = renderRoute('/session/s9/summary', client);
    const prompt = await screen.findByRole('region', { name: 'Klaar voor A2?' });
    expect(prompt).toHaveTextContent(/laatste 5 sessies op A1/);
    expect(await axe(container)).toHaveNoViolations();
    await user.click(within(prompt).getByRole('button', { name: 'Naar A2' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Je niveau is nu A2.');
    expect(calls.find((c) => c.method === 'PUT')!.body).toEqual({ level: 'A2' });
  });

  it('can be declined', async () => {
    const user = userEvent.setup();
    const { client, calls } = fakeApi({
      'GET /sessions/s9': () => session,
      'GET /profile': () => profile(),
      'POST /sessions/s9/complete': () => ({
        sessionId: 's9',
        score: {
          overall: 90,
          perSkill: { reading: 90, writing: 90, listening: 90, speaking: null },
        },
        reviewAccuracy: null,
        levelUpSuggested: true,
        nextLevel: 'A2',
      }),
    });
    renderRoute('/session/s9/summary', client);
    const prompt = await screen.findByRole('region', { name: 'Klaar voor A2?' });
    await user.click(within(prompt).getByRole('button', { name: 'Blijf op A1' }));
    expect(screen.queryByRole('region', { name: 'Klaar voor A2?' })).not.toBeInTheDocument();
    expect(calls.some((c) => c.method === 'PUT')).toBe(false);
  });
});

describe('review mark', () => {
  it('marks a review exercise in the session with text, not colour only', async () => {
    const session: SessionView = {
      sessionId: 's1',
      courseId: 'nl-es',
      level: 'A1',
      exercises: [
        {
          id: 'nl-es.A1.w.0001',
          skill: 'writing',
          type: 'translate',
          instruction: 'Vertaal naar het Spaans.',
          prompt: { text: 'Ik ben student.' },
          isReview: true,
        },
      ],
      attempts: [],
    };
    const { client } = fakeApi({
      'GET /sessions/s1': () => session,
      'GET /profile': () => profile(),
    });
    renderRoute('/session/s1', client);
    expect(await screen.findByText('Herhaling: deze oefening ging eerder mis')).toBeInTheDocument();
  });
});
