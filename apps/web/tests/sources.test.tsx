/** T060 — the "Bronnen" screen: sources and licences (002 FR-024). */
import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { LEVELS, type CourseOverview, type CourseSources } from '@langapp/shared';
import { fakeApi, renderRoute } from './utils.js';

const courses = [
  { id: 'nl-es', name: 'Spaans', levels: ['A1'], scriptDirection: 'ltr' },
  { id: 'nl-fr', name: 'Frans', levels: ['A1'], scriptDirection: 'ltr' },
];
const overview = (concept = false): CourseOverview => ({
  courseId: 'nl-es',
  levels: LEVELS.map((level) => ({
    level,
    available: level === 'A1',
    chapters:
      level === 'A1'
        ? [
            {
              id: 'nl-es.A1.familie',
              number: 3,
              title: 'Familie',
              goal: 'Doel',
              status: 'not-started',
              bestScore: null,
              concept,
              aiChecked: false,
            },
          ]
        : [],
    finished: 0,
  })),
  nextChapterId: 'nl-es.A1.familie',
});
const sources: CourseSources = {
  content: [
    {
      name: 'Tatoeba',
      author: 'CK',
      url: 'https://tatoeba.org/nl/sentences/show/1',
      licence: 'CC-BY-2.0-FR',
      chapters: ['nl-es.A1.familie'],
    },
  ],
  software: [
    { kind: 'software', name: 'Electron', licence: 'MIT', url: 'https://www.electronjs.org' },
    {
      kind: 'voice',
      name: 'Piper-stem X',
      author: 'Lab',
      licence: 'CC-BY-3.0',
      url: 'https://x.org',
    },
    { kind: 'model', name: 'Whisper', licence: 'MIT', url: 'https://github.com/openai/whisper' },
  ],
};
const routes = (s: CourseSources = sources) => ({
  'GET /courses': () => courses,
  'GET /courses/nl-es/sources': () => s,
  'GET /courses/nl-es/chapters': () => overview(true),
  'GET /profile': () => ({
    uiLanguage: 'nl',
    activeCourseId: 'nl-es',
    courses: [],
    keepRecordings: false,
    setupSeen: true,
    features: { explanations: 'on', speech: 'on' },
    createdAt: '2026-12-01T00:00:00.000Z',
  }),
});

describe('Bronnen', () => {
  it('lists content sources with author, licence and chapters, and the software, voices and models', async () => {
    const { client } = fakeApi(routes());
    const { container } = renderRoute('/courses/nl-es/sources', client);
    expect(await screen.findByRole('heading', { level: 1, name: 'Bronnen' })).toBeInTheDocument();
    const content = await screen.findByRole('region', { name: 'Lesmateriaal Spaans' });
    const item = within(content).getByRole('listitem');
    expect(item).toHaveTextContent('Tatoeba (CK)');
    expect(within(item).getByRole('link', { name: /Tatoeba/ })).toHaveAttribute(
      'href',
      'https://tatoeba.org/nl/sentences/show/1',
    );
    expect(within(item).getByRole('link', { name: /CC BY 2\.0 FR/ })).toHaveAttribute(
      'href',
      'https://creativecommons.org/licenses/by/2.0/fr/',
    );
    expect(await within(item).findByText(/A1, hoofdstuk 3: Familie/)).toBeInTheDocument();
    for (const [region, text] of [
      ['Software', 'Electron'],
      ['Stemmen', 'Piper-stem X (Lab)'],
      ['AI-modellen', 'Whisper'],
    ] as const)
      expect(screen.getByRole('region', { name: region })).toHaveTextContent(text);
    expect(await axe(container)).toHaveNoViolations();
  });

  it('says so when a course reuses nothing', async () => {
    const { client } = fakeApi(routes({ ...sources, content: [] }));
    renderRoute('/courses/nl-es/sources', client);
    expect(await screen.findByText(/geen materiaal van anderen/)).toBeInTheDocument();
  });

  it('is linked from the course overview and from the settings (active course)', async () => {
    const one = renderRoute('/courses/nl-es', fakeApi(routes()).client);
    expect(await screen.findByRole('link', { name: 'Bronnen' })).toHaveAttribute(
      'href',
      '/courses/nl-es/sources',
    );
    expect(await screen.findByText('Concept')).toBeInTheDocument();
    one.unmount();
    renderRoute('/settings', fakeApi(routes()).client);
    expect(await screen.findByRole('link', { name: 'Bronnen en licenties' })).toHaveAttribute(
      'href',
      '/courses/nl-es/sources',
    );
  });
});
