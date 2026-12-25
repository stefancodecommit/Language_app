/** T103 — settings: features, recordings, export, delete with explicit confirmation. */
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import type { DataExport, LearnerProfileView } from '@langapp/shared';
import { fakeApi, renderRoute } from './utils.js';

const profile = (over: Partial<LearnerProfileView> = {}): LearnerProfileView => ({
  uiLanguage: 'nl',
  activeCourseId: 'nl-es',
  courses: [],
  keepRecordings: false,
  setupSeen: true,
  features: { explanations: 'on', speech: 'unavailable' },
  createdAt: '2026-12-01T00:00:00.000Z',
  ...over,
});
const exported: DataExport = {
  formatVersion: 1,
  exportedAt: '2026-12-24T10:00:00.000Z',
  app: 'Taal App',
  profile: { _id: 'me' },
  sessions: [{ _id: 's1' }],
  placementTests: [],
  reviewItems: [],
  chapterProgress: [],
};

describe('settings screen', () => {
  it('switches available features and keep-recordings; unavailable ones are explained', async () => {
    const user = userEvent.setup();
    let current = profile();
    const { client, calls } = fakeApi({
      'GET /profile': () => current,
      'PATCH /profile': (body) => {
        const b = body as { features?: { explanations?: 'on' | 'off' }; keepRecordings?: boolean };
        current = {
          ...current,
          ...(b.keepRecordings !== undefined ? { keepRecordings: b.keepRecordings } : {}),
          features: { ...current.features, ...(b.features ?? {}) },
        };
        return current;
      },
    });
    const { container } = renderRoute('/settings', client);
    const explanations = await screen.findByRole('switch', { name: 'Uitleg bij fouten' });
    expect(explanations).toBeChecked();
    const speech = screen.getByRole('switch', { name: 'Spraakherkenning' });
    expect(speech).toBeDisabled();
    expect(screen.getByText(/Spraakherkenning is nog niet geïnstalleerd/)).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();

    await user.click(explanations);
    await vi.waitFor(() =>
      expect(screen.getByRole('switch', { name: 'Uitleg bij fouten' })).not.toBeChecked(),
    );
    expect(calls.find((c) => c.method === 'PATCH')!.body).toEqual({
      features: { explanations: 'off' },
    });

    await user.click(screen.getByRole('switch', { name: 'Opnames van mijn stem bewaren' }));
    await vi.waitFor(() =>
      expect(screen.getByRole('switch', { name: 'Opnames van mijn stem bewaren' })).toBeChecked(),
    );
  });

  it('exports all data through the desktop save dialog', async () => {
    const user = userEvent.setup();
    const saveFile = vi.fn(async () => true);
    const { client } = fakeApi(
      { 'GET /profile': () => profile(), 'GET /data/export': () => exported },
      { saveFile },
    );
    renderRoute('/settings', client);
    await user.click(await screen.findByRole('button', { name: 'Gegevens exporteren' }));
    expect(await screen.findByText('Je gegevens zijn opgeslagen.')).toBeInTheDocument();
    const [name, content] = saveFile.mock.calls[0] as unknown as [string, string];
    expect(name).toMatch(/^taal-app-gegevens-\d{4}-\d{2}-\d{2}\.json$/);
    expect(JSON.parse(content)).toEqual(exported);
  });

  it('deletes all data only after typing the confirmation word', async () => {
    const user = userEvent.setup();
    const { client, calls } = fakeApi({
      'GET /profile': () => profile(),
      'DELETE /data': () => undefined,
      'GET /courses': () => [],
    });
    const { container } = renderRoute('/settings', client);
    await user.click(await screen.findByRole('button', { name: 'Alle gegevens verwijderen' }));
    const confirm = screen.getByRole('button', { name: 'Definitief verwijderen' });
    expect(confirm).toBeDisabled();
    const field = screen.getByRole('textbox', { name: /Typ VERWIJDER/ });
    expect(field).toHaveFocus();
    await user.type(field, 'verwijder');
    expect(confirm).toBeDisabled();
    await user.clear(field);
    await user.type(field, 'VERWIJDER');
    expect(confirm).toBeEnabled();
    expect(await axe(container)).toHaveNoViolations();
    await user.click(confirm);
    expect(await screen.findByRole('heading', { level: 1, name: 'Oefenen' })).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'DELETE')!.body).toEqual({ confirm: 'VERWIJDER' });
  });

  it('can cancel the delete', async () => {
    const user = userEvent.setup();
    const { client, calls } = fakeApi({ 'GET /profile': () => profile() });
    renderRoute('/settings', client);
    await user.click(await screen.findByRole('button', { name: 'Alle gegevens verwijderen' }));
    await user.click(screen.getByRole('button', { name: 'Annuleren' }));
    expect(
      screen.queryByRole('button', { name: 'Definitief verwijderen' }),
    ).not.toBeInTheDocument();
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false);
  });
});
