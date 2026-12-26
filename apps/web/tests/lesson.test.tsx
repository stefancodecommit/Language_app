/** T017 — the chapter screen: tabs, lesson blocks, words, text, starting a round (US1). */
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import type { ChapterProgressView, ChapterView, CourseSummary, SessionView } from '@langapp/shared';
import { fakeApi, renderRoute } from './utils.js';

const ID = 'nl-es.A1.familie';
const progress = (over: Partial<ChapterProgressView> = {}): ChapterProgressView => ({
  status: 'not-started',
  partsOpened: { grammar: null, vocabulary: null, text: null },
  bestScore: null,
  sessions: 0,
  finishedAt: null,
  ...over,
});
const chapter = (over: Partial<ChapterView> = {}): ChapterView => ({
  id: ID,
  courseId: 'nl-es',
  level: 'A1',
  number: 2,
  title: 'Familie',
  goal: 'Je kunt vertellen wie er in je familie zijn.',
  concept: false,
  aiChecked: false,
  lesson: {
    grammar: {
      title: 'Bezit: mi, tu, su',
      blocks: [
        { type: 'p', text: 'Met {{mi}} zeg je "mijn". <b>Geen HTML</b>.' },
        { type: 'table', head: ['', 'Spaans'], rows: [['mijn', '{{mi / mis}}']] },
        {
          type: 'example',
          target: 'Mi madre es profesora.',
          translation: 'Mijn moeder is lerares.',
          audio: 'audio/A1/familie/g01.ogg',
        },
        { type: 'list', items: ['{{mis padres}}: mijn ouders'] },
        { type: 'tip', text: 'Let op het meervoud.' },
      ],
    },
    vocabulary: [
      {
        id: `${ID}.v.001`,
        term: 'la madre',
        partOfSpeech: 'noun',
        gender: 'f',
        meaning: 'de moeder',
        audio: 'audio/A1/familie/v001.ogg',
        example: {
          text: 'Mi madre es profesora.',
          translation: 'Mijn moeder is lerares.',
          audio: 'audio/A1/familie/v001-ex.ogg',
        },
      },
    ],
    text: {
      kind: 'dialogue',
      title: 'Fotos de familia',
      audio: 'audio/A1/familie/text.ogg',
      lines: [
        { speaker: 'Lucía', text: '¿Quién es?', translation: 'Wie is dat?' },
        { speaker: 'Pablo', text: 'Es mi hermano.', translation: 'Dat is mijn broer.' },
      ],
      glossary: [],
    },
  },
  exerciseCount: 4,
  progress: progress(),
  previousChapterId: 'nl-es.A1.kennismaken',
  nextChapterId: null,
  recommendedNext: true,
  ...over,
});
const courses: CourseSummary[] = [
  { id: 'nl-es', name: 'Spaans', levels: ['A1'], scriptDirection: 'ltr' },
];
const session: SessionView = {
  sessionId: 's1',
  courseId: 'nl-es',
  level: 'A1',
  kind: 'chapter',
  chapterId: ID,
  exercises: [
    {
      id: `${ID}.w.001`,
      skill: 'writing',
      type: 'translate',
      instruction: 'Vertaal naar het Spaans.',
      prompt: { text: 'Mijn vader is leraar.' },
      isReview: false,
    },
  ],
  attempts: [],
};

function setup(view: ChapterView = chapter()) {
  const opened: string[] = [];
  const api = fakeApi({
    [`GET /chapters/${ID}`]: () => view,
    'GET /courses': () => courses,
    'GET /profile': () => ({
      uiLanguage: 'nl',
      activeCourseId: 'nl-es',
      courses: [],
      keepRecordings: false,
      setupSeen: true,
      features: { explanations: 'unavailable', speech: 'unavailable' },
      createdAt: '2026-12-01T00:00:00.000Z',
    }),
    [`POST /chapters/${ID}/parts/grammar/opened`]: () => (
      opened.push('grammar'),
      progress({ status: 'in-progress' })
    ),
    [`POST /chapters/${ID}/parts/vocabulary/opened`]: () => (
      opened.push('vocabulary'),
      progress({ status: 'in-progress' })
    ),
    [`POST /chapters/${ID}/parts/text/opened`]: () => (
      opened.push('text'),
      progress({ status: 'in-progress' })
    ),
    [`POST /chapters/${ID}/sessions`]: () => session,
    'GET /sessions/s1': () => session,
  });
  return { ...api, opened };
}

describe('chapter screen', () => {
  it('shows the chapter with its goal and opens the explanation first', async () => {
    const { client, opened } = setup();
    const { container } = renderRoute(`/chapters/${ID}`, client);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Hoofdstuk 2: Familie' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Je kunt vertellen wie er in je familie zijn.')).toBeInTheDocument();
    const tabs = screen.getByRole('tablist', { name: 'Onderdelen van het hoofdstuk' });
    expect(
      within(tabs)
        .getAllByRole('tab')
        .map((t) => t.textContent),
    ).toEqual(['Uitleg', 'Woorden', 'Tekst', 'Oefenen']);
    expect(screen.getByRole('tab', { name: 'Uitleg' })).toHaveAttribute('aria-selected', 'true');
    await vi.waitFor(() => expect(opened).toEqual(['grammar']));
    expect(await axe(container)).toHaveNoViolations();
  });

  it('renders lesson blocks safely, with target-language words marked', async () => {
    const { client } = setup();
    const { container } = renderRoute(`/chapters/${ID}`, client);
    const mi = await screen.findByText('mi', { selector: 'span' });
    expect(mi).toHaveAttribute('lang', 'es');
    expect(mi).toHaveAttribute('dir', 'ltr');
    expect(container.querySelector('b')).toBeNull();
    expect(screen.getByText(/<b>Geen HTML<\/b>/)).toBeInTheDocument();
    const table = screen.getByRole('table');
    expect(within(table).getAllByRole('row')).toHaveLength(2);
    expect(within(table).getByText('mi / mis')).toHaveAttribute('lang', 'es');
    expect(screen.getByText('mis padres', { selector: 'span' }).closest('li')).not.toBeNull();
    expect(screen.getByText('Mi madre es profesora.')).toHaveAttribute('lang', 'es');
    expect(
      screen.getByRole('button', { name: 'Voorbeeld afspelen: Mi madre es profesora.' }),
    ).toBeInTheDocument();
  });

  it('shows words with audio buttons and the text with a translation switch, by keyboard', async () => {
    const user = userEvent.setup();
    const { client, opened } = setup();
    const { container } = renderRoute(`/chapters/${ID}`, client);
    await screen.findByRole('tab', { name: 'Uitleg' });
    screen.getByRole('tab', { name: 'Uitleg' }).focus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'Woorden' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('la madre')).toHaveAttribute('lang', 'es');
    expect(screen.getByText('de moeder')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Uitspraak van la madre afspelen' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Voorbeeldzin bij la madre afspelen' }),
    ).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();

    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'Tekst' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('Lucía')).toBeInTheDocument();
    expect(screen.getByText('¿Quién es?')).toHaveAttribute('lang', 'es');
    expect(screen.getByRole('button', { name: 'Tekst afspelen' })).toBeInTheDocument();
    expect(screen.queryByText('Wie is dat?')).not.toBeInTheDocument();
    await user.click(screen.getByRole('switch', { name: 'Vertaling tonen' }));
    expect(screen.getByText('Wie is dat?')).toBeInTheDocument();
    await vi.waitFor(() => expect(opened).toEqual(['grammar', 'vocabulary', 'text']));
    expect(await axe(container)).toHaveNoViolations();
  });

  it('starts a chapter round from the exercises tab', async () => {
    const user = userEvent.setup();
    const { client } = setup(
      chapter({
        progress: progress({
          status: 'in-progress',
          bestScore: 50,
          sessions: 1,
          partsOpened: { grammar: 'x', vocabulary: null, text: null },
        }),
      }),
    );
    renderRoute(`/chapters/${ID}`, client);
    await user.click(await screen.findByRole('tab', { name: 'Oefenen' }));
    expect(screen.getByText(/4 oefeningen/)).toBeInTheDocument();
    expect(screen.getByText(/Beste score tot nu toe: 50%/)).toBeInTheDocument();
    expect(screen.getByText(/Bekijk ook nog: Woorden, Tekst/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Opnieuw oefenen' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Oefensessie' }),
    ).toBeInTheDocument();
  });

  it('marks a concept chapter and a finished chapter', async () => {
    const { client } = setup(
      chapter({
        concept: true,
        progress: progress({
          status: 'finished',
          bestScore: 90,
          finishedAt: '2026-12-24T10:00:00.000Z',
          partsOpened: { grammar: 'x', vocabulary: 'x', text: 'x' },
        }),
      }),
    );
    renderRoute(`/chapters/${ID}`, client);
    expect(await screen.findByText(/Concept: nog niet nagekeken/)).toBeInTheDocument();
    expect(screen.getByText(/Afgerond/)).toBeInTheDocument();
  });

  it('says when a chapter was checked by AI only', async () => {
    const { client } = setup(chapter({ aiChecked: true }));
    renderRoute(`/chapters/${ID}`, client);
    expect(await screen.findByText(/AI-gecontroleerd: .*niet door een docent/)).toBeInTheDocument();
    expect(screen.queryByText(/Concept/)).not.toBeInTheDocument();
  });

  it('shows HTML in any lesson text as plain text (002 T086)', async () => {
    const html = '<img src="x" onerror="alert(1)">';
    const c = chapter();
    c.title = html;
    c.goal = html;
    c.lesson.grammar = {
      title: html,
      blocks: [
        { type: 'p', text: `${html} {{${html}}}` },
        { type: 'list', items: [html] },
        { type: 'table', head: [html], rows: [[html]] },
        { type: 'example', target: html, translation: html },
        { type: 'tip', text: html },
      ],
    };
    Object.assign(c.lesson.vocabulary[0]!, { term: html, meaning: html });
    c.lesson.vocabulary[0]!.example.text = html;
    c.lesson.text.title = html;
    c.lesson.text.lines = [{ speaker: html, text: html, translation: html }];
    const user = userEvent.setup();
    const { client } = fakeApi({
      [`GET /chapters/${ID}`]: () => c,
      'GET /courses': () => courses,
      [`POST /chapters/${ID}/parts/grammar/opened`]: () => progress(),
      [`POST /chapters/${ID}/parts/vocabulary/opened`]: () => progress(),
      [`POST /chapters/${ID}/parts/text/opened`]: () => progress(),
    });
    const { container } = renderRoute(`/chapters/${ID}`, client);
    for (const tab of ['Uitleg', 'Woorden', 'Tekst']) {
      await user.click(await screen.findByRole('tab', { name: tab }));
      expect(screen.getByRole('tabpanel').textContent).toContain(html);
      expect(container.querySelector('img')).toBeNull();
    }
  });
});
