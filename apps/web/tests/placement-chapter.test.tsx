/** T051 — placement result with a starting chapter: accept it or choose another (002 US4). */
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { LEVELS, type CourseOverview, type PlacementResult } from '@langapp/shared';
import { fakeApi, renderRoute } from './utils.js';

const chapter = (level: string, number: number, title: string, status = 'not-started') => ({
  id: `nl-es.${level}.c${number}`,
  number,
  title,
  goal: 'Doel',
  status: status as 'not-started',
  bestScore: null,
  concept: false,
  aiChecked: false,
});
const overview = (skipped = false): CourseOverview => ({
  courseId: 'nl-es',
  levels: LEVELS.map((level) => {
    const s = skipped ? 'skipped' : 'not-started';
    const chapters =
      level === 'A1'
        ? [
            chapter('A1', 1, 'Kennismaken', s),
            chapter('A1', 2, 'Familie', s),
            chapter('A1', 3, 'Wonen'),
          ]
        : level === 'A2'
          ? [chapter('A2', 1, 'Op reis'), chapter('A2', 2, 'Werk')]
          : [];
    return { level, available: chapters.length > 0, chapters, finished: 0 };
  }),
  nextChapterId: skipped ? 'nl-es.A1.c3' : 'nl-es.A1.c1',
});
const result = (over: Partial<PlacementResult> = {}): PlacementResult => ({
  testId: 't1',
  recommendedLevel: 'A1',
  recommendedChapterId: 'nl-es.A1.c3',
  perSkill: { reading: 83, writing: 67, listening: 100, speaking: null },
  completedAt: '2026-12-20T10:00:00.000Z',
  chosenLevel: null,
  chosenChapterId: null,
  elapsedMs: 60_000,
  ...over,
});

function setup(over: Partial<PlacementResult> = {}) {
  let chosen = false;
  const api = fakeApi({
    'GET /placement/t1': () => ({
      testId: 't1',
      courseId: 'nl-es',
      status: 'completed',
      block: null,
      answeredInBlock: 0,
      maxBlocks: 8,
      elapsedMs: 60_000,
      resumed: false,
      result: result(over),
    }),
    'GET /courses': () => [
      { id: 'nl-es', name: 'Spaans', levels: ['A1', 'A2', 'B1'], scriptDirection: 'ltr' },
    ],
    'GET /courses/nl-es/placement': () => ({ results: [result(over)], inProgress: null }),
    'GET /courses/nl-es/chapters': () => overview(chosen),
    'GET /profile': () => ({
      uiLanguage: 'nl',
      activeCourseId: 'nl-es',
      courses: [{ courseId: 'nl-es', currentLevel: 'A1', startedAt: '2026-12-01T00:00:00.000Z' }],
      keepRecordings: false,
      setupSeen: true,
      features: { explanations: 'on', speech: 'on' },
      createdAt: '2026-12-01T00:00:00.000Z',
    }),
    'POST /placement/t1/choice': (body) => {
      chosen = true;
      const b = body as { level: 'A1'; chapterId?: string };
      return result({ chosenLevel: b.level, chosenChapterId: b.chapterId ?? null });
    },
  });
  const view = renderRoute('/placement/t1/result', api.client);
  const sent = () => api.calls.find((c) => c.path === '/placement/t1/choice')?.body;
  return { ...view, sent, user: userEvent.setup() };
}

describe('placement result with chapters', () => {
  it('shows level and starting chapter; accepting makes it the next step', async () => {
    const { container, sent, user } = setup();
    expect(await screen.findByText('Aanbevolen niveau: A1 – Beginner')).toBeInTheDocument();
    expect(await screen.findByText('Begin bij: A1 · Hoofdstuk 3: Wonen')).toBeInTheDocument();
    expect(screen.getByText(/Eerdere hoofdstukken worden overgeslagen/)).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
    await user.click(screen.getByRole('button', { name: 'Begin bij hoofdstuk 3' }));
    expect(
      await screen.findByRole('link', { name: 'Verder met hoofdstuk 3: Wonen' }),
    ).toBeInTheDocument();
    expect(sent()).toEqual({ level: 'A1', chapterId: 'nl-es.A1.c3' });
    await user.click(screen.getByRole('link', { name: 'Cursusoverzicht' }));
    expect(await screen.findAllByText('Overgeslagen via de niveautest')).toHaveLength(2);
  });

  it('sends the level of the chapter when that is the next level', async () => {
    const { sent, user } = setup({ recommendedChapterId: 'nl-es.A2.c1' });
    expect(await screen.findByText('Begin bij: A2 · Hoofdstuk 1: Op reis')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Begin bij hoofdstuk 1' }));
    await screen.findByRole('heading', { level: 1, name: 'Oefenen' });
    expect(sent()).toEqual({ level: 'A2', chapterId: 'nl-es.A2.c1' });
  });

  it('lets the learner choose another level and chapter', async () => {
    const { container, sent, user } = setup();
    await user.click(
      await screen.findByRole('button', { name: 'Kies een ander niveau of hoofdstuk' }),
    );
    // The recommendation is preselected.
    expect(screen.getByRole('radio', { name: 'A1 – Beginner' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Hoofdstuk 3: Wonen' })).toBeChecked();
    await user.click(
      within(screen.getByRole('radiogroup', { name: 'Niveau' })).getByText('A2 – Basis'),
    );
    const chapters = screen.getByRole('radiogroup', { name: 'Begin bij hoofdstuk' });
    expect(within(chapters).getByRole('radio', { name: 'Hoofdstuk 1: Op reis' })).toBeChecked();
    await user.click(within(chapters).getByText('Hoofdstuk 2: Werk'));
    expect(await axe(container)).toHaveNoViolations();
    await user.click(screen.getByRole('button', { name: 'Hier beginnen' }));
    await screen.findByRole('heading', { level: 1, name: 'Oefenen' });
    expect(sent()).toEqual({ level: 'A2', chapterId: 'nl-es.A2.c2' });
  });

  it('asks only for the level when it has no chapters', async () => {
    const { sent, user } = setup();
    await user.click(
      await screen.findByRole('button', { name: 'Kies een ander niveau of hoofdstuk' }),
    );
    await user.click(screen.getByText('B1 – Gemiddeld'));
    expect(screen.queryByRole('radiogroup', { name: 'Begin bij hoofdstuk' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Hier beginnen' }));
    await screen.findByRole('heading', { level: 1, name: 'Oefenen' });
    expect(sent()).toEqual({ level: 'B1' });
  });
});
