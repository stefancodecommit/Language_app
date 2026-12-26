/** T029 — the course overview and the chapter actions on the home screen (US2). */
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import type {
  ChapterView,
  CourseOverview,
  CourseSummary,
  LearnerProfileView,
} from '@langapp/shared';
import { fakeApi, renderRoute } from './utils.js';

const profile = (over: Partial<LearnerProfileView> = {}): LearnerProfileView => ({
  uiLanguage: 'nl',
  activeCourseId: 'nl-es',
  courses: [{ courseId: 'nl-es', currentLevel: 'A1', startedAt: '2026-12-01T00:00:00.000Z' }],
  keepRecordings: false,
  setupSeen: true,
  features: { explanations: 'unavailable', speech: 'unavailable' },
  createdAt: '2026-12-01T00:00:00.000Z',
  ...over,
});
const courses: CourseSummary[] = [
  { id: 'nl-es', name: 'Spaans', levels: ['A1', 'A2'], scriptDirection: 'ltr' },
];
const chapter = (
  number: number,
  id: string,
  title: string,
  status: CourseOverview['levels'][number]['chapters'][number]['status'],
  bestScore: number | null = null,
) => ({
  id,
  number,
  title,
  goal: `Doel van ${title}.`,
  status,
  bestScore,
  concept: false,
  aiChecked: false,
});
const overview: CourseOverview = {
  courseId: 'nl-es',
  levels: [
    {
      level: 'A1',
      available: true,
      chapters: [
        chapter(1, 'nl-es.A1.kennismaken', 'Kennismaken', 'finished', 90),
        chapter(2, 'nl-es.A1.getallen', 'Getallen', 'in-progress', 55),
        chapter(3, 'nl-es.A1.familie', 'Familie', 'not-started'),
        chapter(4, 'nl-es.A1.wonen', 'Wonen', 'skipped'),
      ],
      finished: 1,
    },
    ...(['A2', 'B1', 'B2', 'C1', 'C2'] as const).map((level) => ({
      level,
      available: false,
      chapters: [],
      finished: 0,
    })),
  ],
  nextChapterId: 'nl-es.A1.getallen',
};

describe('course overview', () => {
  it('shows levels, chapters with status as text and icon, and the next step', async () => {
    const { client } = fakeApi({
      'GET /courses': () => courses,
      'GET /courses/nl-es/chapters': () => overview,
    });
    const { container } = renderRoute('/courses/nl-es', client);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Spaans: cursusoverzicht' }),
    ).toBeInTheDocument();
    const a1 = screen.getByRole('region', { name: 'A1 – Beginner' });
    expect(within(a1).getByText('1 van 4 hoofdstukken afgerond')).toBeInTheDocument();
    const items = within(a1).getAllByRole('listitem');
    expect(items[0]).toHaveTextContent('Afgerond (90%)');
    expect(items[1]).toHaveTextContent('Bezig (beste score 55%)');
    expect(items[1]).toHaveTextContent('Volgende stap');
    expect(items[2]).toHaveTextContent('Nog niet begonnen');
    expect(items[3]).toHaveTextContent('Overgeslagen via de niveautest');
    for (const item of items) expect(item.querySelector('[aria-hidden="true"]')).not.toBeNull();
    const next = within(items[1]!).getByRole('link', { name: /Hoofdstuk 2: Getallen/ });
    expect(next).toHaveAttribute('href', '/chapters/nl-es.A1.getallen');
    expect(screen.getByRole('link', { name: 'Verder met hoofdstuk 2: Getallen' })).toHaveAttribute(
      'href',
      '/chapters/nl-es.A1.getallen',
    );
    expect(screen.getByRole('region', { name: 'A2 – Basis' })).toHaveTextContent(
      'Nog niet beschikbaar',
    );
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe('home screen with chapters', () => {
  it('offers to continue with the next chapter, mixed practice and the overview', async () => {
    const { client } = fakeApi({
      'GET /courses': () => courses,
      'GET /profile': () => profile(),
      'GET /courses/nl-es/placement': () => ({ results: [], inProgress: null }),
      'GET /courses/nl-es/chapters': () => overview,
    });
    const { container } = renderRoute('/', client);
    expect(
      await screen.findByRole('link', { name: 'Verder met hoofdstuk 2: Getallen' }),
    ).toHaveAttribute('href', '/chapters/nl-es.A1.getallen');
    expect(screen.getByRole('button', { name: 'Gemengd oefenen' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Cursusoverzicht' })).toHaveAttribute(
      'href',
      '/courses/nl-es',
    );
    expect(await axe(container)).toHaveNoViolations();
  });

  it('does not treat a learner who started through the overview as new', async () => {
    const { client } = fakeApi({
      'GET /courses': () => courses,
      // No level was ever chosen, but chapter 1 is finished.
      'GET /profile': () => profile({ courses: [], activeCourseId: null }),
      'GET /courses/nl-es/placement': () => ({ results: [], inProgress: null }),
      'GET /courses/nl-es/chapters': () => overview,
    });
    renderRoute('/', client);
    expect(
      await screen.findByRole('link', { name: 'Verder met hoofdstuk 2: Getallen' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Gemengd oefenen' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Begin bij hoofdstuk 1' })).toBeNull();
    expect(screen.queryByText(/Nieuw in deze cursus/)).toBeNull();
  });

  it('starts a new learner at chapter 1', async () => {
    const user = userEvent.setup();
    const fresh: CourseOverview = {
      ...overview,
      levels: overview.levels.map((l) => ({
        ...l,
        chapters: l.chapters.map((c) => ({ ...c, status: 'not-started', bestScore: null })),
        finished: 0,
      })),
      nextChapterId: 'nl-es.A1.kennismaken',
    };
    const { client, calls } = fakeApi({
      'GET /courses': () => courses,
      'GET /profile': () => profile({ courses: [], activeCourseId: null }),
      'GET /courses/nl-es/placement': () => ({ results: [], inProgress: null }),
      'GET /courses/nl-es/chapters': () => fresh,
      'PUT /profile/courses/nl-es/level': () => profile(),
      'PATCH /profile': () => profile(),
      'GET /chapters/nl-es.A1.kennismaken': () =>
        ({ id: 'nl-es.A1.kennismaken' }) as unknown as ChapterView,
    });
    renderRoute('/', client);
    await user.click(await screen.findByRole('button', { name: 'Begin bij hoofdstuk 1' }));
    // The click starts an async mutation; the chapter page loads once it is done.
    await vi.waitFor(() =>
      expect(calls.some((c) => c.path === '/chapters/nl-es.A1.kennismaken')).toBe(true),
    );
    expect(calls.find((c) => c.path === '/profile/courses/nl-es/level')!.body).toEqual({
      level: 'A1',
    });
  });
});

describe('chapter after the next step', () => {
  it('opens with a note that earlier chapters come first', async () => {
    const later: ChapterView = {
      id: 'nl-es.A1.wonen',
      courseId: 'nl-es',
      level: 'A1',
      number: 4,
      title: 'Wonen',
      goal: 'Je kunt vertellen waar je woont.',
      concept: false,
      aiChecked: false,
      lesson: {
        grammar: { title: 'Hay', blocks: [{ type: 'p', text: 'Met {{hay}} zeg je wat er is.' }] },
        vocabulary: [],
        text: {
          kind: 'text',
          title: 'Mi casa',
          audio: 'audio/x.ogg',
          lines: [{ text: 'Hola.', translation: 'Hallo.' }],
          glossary: [],
        },
      },
      exerciseCount: 4,
      progress: {
        status: 'not-started',
        partsOpened: { grammar: 'x', vocabulary: null, text: null },
        bestScore: null,
        sessions: 0,
        finishedAt: null,
      },
      previousChapterId: 'nl-es.A1.familie',
      nextChapterId: null,
      recommendedNext: false,
    };
    const { client } = fakeApi({
      'GET /chapters/nl-es.A1.wonen': () => later,
      'GET /courses': () => courses,
      'GET /courses/nl-es/chapters': () => overview,
    });
    renderRoute('/chapters/nl-es.A1.wonen', client);
    const note = await screen.findByRole('note');
    expect(note).toHaveTextContent(
      'Je bent nog niet zo ver. We raden aan eerst hoofdstuk 2: Getallen te doen.',
    );
    expect(within(note).getByRole('link', { name: 'Naar hoofdstuk 2: Getallen' })).toHaveAttribute(
      'href',
      '/chapters/nl-es.A1.getallen',
    );
  });
});
