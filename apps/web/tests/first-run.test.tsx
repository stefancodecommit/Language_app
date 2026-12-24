/** The first-run check runs once per app start, not on every navigation (R12: shown once). */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { ApiProvider } from '../src/api/context.js';
import { AppRoutes } from '../src/App.js';
import { FirstRun } from '../src/components/FirstRun.js';
import { fakeApi } from './utils.js';
import '../src/i18n/index.js';

describe('FirstRun', () => {
  it('opens the setup screen once, and not again when the learner navigates away', async () => {
    const user = userEvent.setup();
    const { client, calls } = fakeApi({
      'GET /profile': () => ({
        uiLanguage: 'nl',
        activeCourseId: null,
        courses: [],
        keepRecordings: false,
        setupSeen: false,
        features: { explanations: 'unavailable', speech: 'unavailable' },
        createdAt: '2026-12-01T00:00:00.000Z',
      }),
      'GET /courses': () => [],
      'GET /models': () => [
        { id: 'whisper-small', purpose: 'speech', sizeBytes: 1, state: 'missing' },
      ],
    });
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ApiProvider client={client}>
          <MemoryRouter>
            <FirstRun />
            <AppRoutes />
          </MemoryRouter>
        </ApiProvider>
      </QueryClientProvider>,
    );
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Spraak en uitleg instellen' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: 'Voortgang' }));
    await user.click(screen.getByRole('link', { name: 'Oefenen' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Oefenen' })).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.getByRole('heading', { level: 1, name: 'Oefenen' })).toBeInTheDocument();
    const modelChecks = calls.filter((c) => c.path === '/models' && c.method === 'GET');
    // FirstRun checked once; the setup screen itself loads the list once more.
    expect(modelChecks.length).toBeLessThanOrEqual(2);
  });
});
