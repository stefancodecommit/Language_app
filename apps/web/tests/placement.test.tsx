/** T076 — placement screens: offer, progress without a time limit, pause, result and choice. */
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import type {
  CourseSummary,
  ExerciseView,
  LearnerProfileView,
  PlacementHistory,
  PlacementResult,
  PlacementView,
  SessionView,
} from '@langapp/shared';
import { fakeApi, renderRoute } from './utils.js';

const profile = (over: Partial<LearnerProfileView> = {}): LearnerProfileView => ({
  uiLanguage: 'nl',
  activeCourseId: null,
  courses: [],
  keepRecordings: false,
  setupSeen: true,
  features: { explanations: 'unavailable', speech: 'unavailable' },
  createdAt: '2026-12-01T00:00:00.000Z',
  ...over,
});
const courses: CourseSummary[] = [
  {
    id: 'nl-es',
    name: 'Spaans',
    levels: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'],
    scriptDirection: 'ltr',
  },
];
const noHistory: PlacementHistory = { results: [], inProgress: null };
const mc = (n: number): ExerciseView => ({
  id: `nl-es.A2.r.000${n}`,
  skill: 'reading',
  type: 'multiple-choice',
  instruction: 'Lees de tekst en beantwoord de vraag.',
  prompt: { passage: 'Ayer fui al mercado.', text: `Vraag ${n}?` },
  choices: ['ja', 'nee'],
  isReview: false,
});
const result = (over: Partial<PlacementResult> = {}): PlacementResult => ({
  testId: 't1',
  recommendedLevel: 'B1',
  perSkill: { reading: 83, writing: 67, listening: 100, speaking: null },
  completedAt: '2026-12-20T10:00:00.000Z',
  chosenLevel: null,
  recommendedChapterId: null,
  chosenChapterId: null,
  elapsedMs: 14 * 60_000,
  ...over,
});
const view = (over: Partial<PlacementView> = {}): PlacementView => ({
  testId: 't1',
  courseId: 'nl-es',
  status: 'in-progress',
  block: { number: 1, level: 'A2', exercises: [mc(1), mc(2)] },
  answeredInBlock: 0,
  maxBlocks: 8,
  elapsedMs: 125_000,
  resumed: false,
  result: null,
  ...over,
});

describe('course choice for a course not yet started', () => {
  it('offers the placement test or a start at A1', async () => {
    const user = userEvent.setup();
    const { client, calls } = fakeApi({
      'GET /courses': () => courses,
      'GET /profile': () => profile(),
      'GET /courses/nl-es/placement': () => noHistory,
      'POST /courses/nl-es/placement': () => view(),
      'GET /placement/t1': () => view(),
    });
    const { container } = renderRoute('/', client);
    expect(await screen.findByText(/Je bent nog niet begonnen met Spaans/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Begin bij A1' })).toBeInTheDocument();
    expect(screen.queryByRole('radiogroup', { name: 'Niveau' })).not.toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();

    await user.click(screen.getByRole('button', { name: 'Niveautest doen (± 25 minuten)' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Niveautest' }),
    ).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'POST' && c.path === '/courses/nl-es/placement')).toBe(
      true,
    );
  });

  it('starts at A1 directly', async () => {
    const user = userEvent.setup();
    const session: SessionView = {
      sessionId: 's1',
      courseId: 'nl-es',
      level: 'A1',
      exercises: [{ ...mc(1), id: 'nl-es.A1.r.0001' }],
      attempts: [],
    };
    const { client, calls } = fakeApi({
      'GET /courses': () => courses,
      'GET /profile': () => profile(),
      'GET /courses/nl-es/placement': () => noHistory,
      'PUT /profile/courses/nl-es/level': () => profile(),
      'PATCH /profile': () => profile(),
      'POST /courses/nl-es/sessions': () => session,
      'GET /sessions/s1': () => session,
    });
    renderRoute('/', client);
    await user.click(await screen.findByRole('button', { name: 'Begin bij A1' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Oefensessie' }),
    ).toBeInTheDocument();
    expect(calls.find((c) => c.path === '/profile/courses/nl-es/level')!.body).toEqual({
      level: 'A1',
    });
  });

  it('offers to resume or restart an unfinished test', async () => {
    const user = userEvent.setup();
    const { client, calls } = fakeApi({
      'GET /courses': () => courses,
      'GET /profile': () => profile(),
      'GET /courses/nl-es/placement': () => ({
        results: [],
        inProgress: { testId: 't1', blockNumber: 2, answeredInBlock: 3 },
      }),
      'DELETE /placement/t1': () => undefined,
      'POST /courses/nl-es/placement': () => view({ testId: 't2' }),
      'GET /placement/t2': () => view({ testId: 't2' }),
    });
    renderRoute('/', client);
    expect(await screen.findByText(/nog niet af \(blok 2\)/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Verder met de niveautest' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Niveautest opnieuw beginnen' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Niveautest' }),
    ).toBeInTheDocument();
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual(
      expect.arrayContaining(['DELETE /placement/t1', 'POST /courses/nl-es/placement']),
    );
  });
});

describe('placement screen', () => {
  it('shows progress and elapsed time, no countdown, and can pause and resume', async () => {
    const user = userEvent.setup();
    const { client } = fakeApi({
      'GET /placement/t1': () => view(),
      'GET /profile': () => profile(),
    });
    const { container } = renderRoute('/placement/t1', client);
    expect(await screen.findByText('Blok 1 (maximaal 8) · vraag 1 van 2')).toBeInTheDocument();
    expect(screen.getByText('Verstreken tijd: 2 minuten')).toBeInTheDocument();
    expect(screen.getByText(/geen tijdslimiet/)).toBeInTheDocument();
    expect(screen.queryByRole('timer')).not.toBeInTheDocument();
    expect(container.textContent).not.toMatch(/resterend|nog \d+ min/i);
    expect(await axe(container)).toHaveNoViolations();

    await user.click(screen.getByRole('button', { name: 'Pauzeren' }));
    expect(screen.getByText(/gepauzeerd/)).toBeInTheDocument();
    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Verder gaan' })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('radiogroup', { name: 'Vraag 1?' })).toBeInTheDocument();
  });

  it('only says right or wrong, then moves on and announces a new block', async () => {
    const user = userEvent.setup();
    let answers = 0;
    const { client, calls } = fakeApi({
      'GET /placement/t1': () => view(),
      'GET /profile': () => profile(),
      'POST /placement/t1/answers': () => {
        answers++;
        return answers === 1
          ? { feedback: { result: 'incorrect' }, next: { kind: 'same-block' } }
          : {
              feedback: { result: 'correct' },
              next: { kind: 'block', block: { number: 2, level: 'B1', exercises: [mc(3)] } },
            };
      },
    });
    renderRoute('/placement/t1', client);
    await user.click(await screen.findByText('nee'));
    await user.click(screen.getByRole('button', { name: 'Controleren' }));
    const status = await screen.findByText('Niet goed');
    expect(status.closest('[role="status"]')).not.toBeNull();
    expect(screen.queryByText('Juiste antwoord:')).not.toBeInTheDocument();
    expect(calls.find((c) => c.method === 'POST')!.body).toMatchObject({
      exerciseId: 'nl-es.A2.r.0001',
      response: 'nee',
      activeMs: expect.any(Number),
    });
    const next = screen.getByRole('button', { name: 'Volgende vraag' });
    expect(next).toHaveFocus();
    await user.click(next);
    expect(screen.getByText('Blok 1 (maximaal 8) · vraag 2 van 2')).toBeInTheDocument();

    await user.click(screen.getByText('ja'));
    await user.click(screen.getByRole('button', { name: 'Controleren' }));
    await user.click(await screen.findByRole('button', { name: 'Volgende vraag' }));
    expect(screen.getByText('Blok 2 (maximaal 8) · vraag 1 van 1')).toBeInTheDocument();
    expect(screen.getByText('Blok 2 begint.')).toBeInTheDocument();
  });

  it('goes to the result when the test is completed', async () => {
    const user = userEvent.setup();
    const done = view({ status: 'completed', block: null, result: result() });
    let completed = false;
    const { client } = fakeApi({
      'GET /placement/t1': () =>
        completed ? done : view({ block: { number: 3, level: 'B2', exercises: [mc(1)] } }),
      'GET /profile': () => profile(),
      'GET /courses': () => courses,
      'GET /courses/nl-es/placement': () => ({ results: [result()], inProgress: null }),
      'POST /placement/t1/answers': () => {
        completed = true;
        return { feedback: { result: 'incorrect' }, next: { kind: 'completed', result: result() } };
      },
    });
    renderRoute('/placement/t1', client);
    await user.click(await screen.findByText('ja'));
    await user.click(screen.getByRole('button', { name: 'Controleren' }));
    await user.click(await screen.findByRole('button', { name: 'Volgende vraag' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Uitslag niveautest' }),
    ).toBeInTheDocument();
  });
});

describe('placement result', () => {
  const routes = (calls: { level?: string }) => ({
    'GET /placement/t1': () => view({ status: 'completed', block: null, result: result() }),
    'GET /courses': () => courses,
    'GET /profile': () => profile(),
    'GET /courses/nl-es/placement': () => ({
      results: [
        result(),
        result({ testId: 't0', recommendedLevel: 'A2', completedAt: '2026-11-01T10:00:00.000Z' }),
      ],
      inProgress: null,
    }),
    'POST /placement/t1/choice': (body: unknown) => {
      calls.level = (body as { level: string }).level;
      return result({ chosenLevel: calls.level as 'B1' });
    },
  });

  it('shows the recommendation per skill and accepts it', async () => {
    const user = userEvent.setup();
    const chosen: { level?: string } = {};
    const { client } = fakeApi(routes(chosen));
    const { container } = renderRoute('/placement/t1/result', client);
    expect(await screen.findByText('Aanbevolen niveau: B1 – Gemiddeld')).toBeInTheDocument();
    expect(screen.getByRole('meter', { name: 'Lezen' })).toHaveAttribute('aria-valuenow', '83');
    expect(screen.getByText('niet getest')).toBeInTheDocument();
    expect(screen.getByText('Duur: 14 minuten')).toBeInTheDocument();
    const history = await screen.findByRole('region', { name: 'Eerdere uitslagen' });
    expect(within(history).getByText(/aanbevolen A2/)).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();

    await user.click(screen.getByRole('button', { name: 'Begin op B1' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Oefenen' })).toBeInTheDocument();
    expect(chosen.level).toBe('B1');
  });

  it('lets the learner choose another level', async () => {
    const user = userEvent.setup();
    const chosen: { level?: string } = {};
    const { client } = fakeApi(routes(chosen));
    renderRoute('/placement/t1/result', client);
    await user.click(await screen.findByRole('button', { name: 'Kies een ander niveau' }));
    const group = screen.getByRole('radiogroup', { name: 'Niveau' });
    await user.click(within(group).getByText('A2 – Basis'));
    await user.click(screen.getByRole('button', { name: 'Dit niveau kiezen' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Oefenen' })).toBeInTheDocument();
    expect(chosen.level).toBe('A2');
  });
});
