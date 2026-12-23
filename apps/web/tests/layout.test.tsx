import { describe, it, expect } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'vitest-axe';
import { fakeApi, renderRoute } from './utils.js';

const api = () =>
  fakeApi({
    'GET /courses': () => [],
    'GET /profile': () => ({
      uiLanguage: 'nl',
      activeCourseId: null,
      courses: [],
      keepRecordings: false,
      setupSeen: true,
      features: { explanations: 'unavailable', speech: 'unavailable' },
      createdAt: '2026-12-23T00:00:00.000Z',
    }),
    'GET /models': () => [],
  });

describe('app shell and layout (T043)', () => {
  it('has a skip link as the first focusable element, pointing at main', async () => {
    renderRoute('/', api().client);
    await userEvent.tab();
    const skip = screen.getByRole('link', { name: 'Naar de inhoud' });
    expect(skip).toHaveFocus();
    expect(skip).toHaveAttribute('href', '#main');
    expect(document.getElementById('main')).toBe(screen.getByRole('main'));
  });

  it('has banner, labelled navigation and main landmarks', () => {
    renderRoute('/', api().client);
    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Hoofdmenu' })).toBeInTheDocument();
    expect(screen.getByRole('main')).toBeInTheDocument();
  });

  it('marks the current page in the navigation', () => {
    renderRoute('/', api().client);
    expect(screen.getByRole('link', { name: 'Oefenen' })).toHaveAttribute('aria-current', 'page');
  });

  it('moves focus to the page heading on route change', async () => {
    renderRoute('/', api().client);
    await userEvent.click(screen.getByRole('link', { name: 'Voortgang' }));
    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1, name: 'Voortgang' })).toHaveFocus(),
    );
  });

  it('sets lang and dir on the document', () => {
    renderRoute('/', api().client);
    expect(document.documentElement.lang).toBe('nl');
    expect(document.documentElement.dir).toBe('ltr');
  });

  it('shows a not-found page for an unknown route', () => {
    renderRoute('/does-not-exist', api().client);
    expect(
      screen.getByRole('heading', { level: 1, name: 'Pagina niet gevonden' }),
    ).toBeInTheDocument();
  });

  it('has no axe violations', async () => {
    const { container } = renderRoute('/', api().client);
    expect(await axe(container)).toHaveNoViolations();
  });
});
