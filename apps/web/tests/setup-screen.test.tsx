import { describe, it, expect, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'vitest-axe';
import type { ModelStatus } from '@langapp/shared';
import { fakeApi, renderRoute } from './utils.js';

const llm: ModelStatus = {
  id: 'qwen3-4b-instruct-q4km',
  purpose: 'explanations',
  sizeBytes: 2_497_281_120,
  source: 'huggingface.co',
  state: 'missing',
};
const small: ModelStatus = {
  id: 'whisper-small',
  purpose: 'speech',
  sizeBytes: 487_601_967,
  source: 'huggingface.co',
  state: 'missing',
};
const base: ModelStatus = {
  id: 'whisper-base',
  purpose: 'speech',
  sizeBytes: 147_951_465,
  source: 'huggingface.co',
  fallback: true,
  state: 'missing',
};

const profile = {
  uiLanguage: 'nl',
  activeCourseId: null,
  courses: [],
  keepRecordings: false,
  setupSeen: true,
  features: { explanations: 'unavailable', speech: 'unavailable' },
  createdAt: '2026-12-23T00:00:00.000Z',
};

function setup(models: ModelStatus[] = [llm, small, base], bridge = {}) {
  const state = { models };
  const api = fakeApi(
    {
      'GET /models': () => state.models,
      'POST /models/qwen3-4b-instruct-q4km/download': () => ({
        ...llm,
        state: 'downloading',
        progress: 0,
      }),
      'POST /models/whisper-small/download': () => ({
        ...small,
        state: 'downloading',
        progress: 0,
      }),
      'POST /models/whisper-small/import': () => ({ ...small, state: 'ready' }),
      'GET /courses': () => [],
      'GET /profile': () => profile,
    },
    bridge,
  );
  return { ...api, state };
}

describe('Setup screen (T045, R12, FR-028)', () => {
  it('explains what is downloaded, its size, from where, and that no learner data is sent', async () => {
    const { client } = setup();
    renderRoute('/setup', client);
    expect(await screen.findByText('Uitleg bij fouten')).toBeInTheDocument();
    expect(screen.getByText('Spraakherkenning')).toBeInTheDocument();
    expect(screen.getByText(/2,5 GB/)).toBeInTheDocument();
    expect(screen.getByText(/488 MB/)).toBeInTheDocument();
    expect(screen.getAllByText(/huggingface\.co/).length).toBeGreaterThan(0);
    expect(screen.getByText(/geen gegevens over jou/i)).toBeInTheDocument();
    expect(screen.getByText(/Totaal te downloaden: 3,0 GB/)).toBeInTheDocument();
  });

  it('downloads nothing until the learner explicitly consents', async () => {
    const { client, calls } = setup();
    renderRoute('/setup', client);
    await screen.findByText('Uitleg bij fouten');
    expect(calls.filter((c) => c.method === 'POST')).toEqual([]);
    await userEvent.click(screen.getByRole('button', { name: 'Downloaden starten' }));
    await waitFor(() =>
      expect(
        calls
          .filter((c) => c.method === 'POST')
          .map((c) => c.path)
          .sort(),
      ).toEqual(['/models/qwen3-4b-instruct-q4km/download', '/models/whisper-small/download']),
    );
  });

  it('shows and announces download progress', async () => {
    const { client } = setup([
      { ...llm, state: 'downloading', progress: 0.45 },
      { ...small, state: 'ready' },
      base,
    ]);
    renderRoute('/setup', client);
    const bar = await screen.findByRole('progressbar', { name: /Uitleg bij fouten/ });
    expect(bar).toHaveAttribute('aria-valuenow', '45');
    expect(screen.getByRole('status')).toHaveTextContent('Bezig met downloaden: 45%');
  });

  it('imports a model from a file the learner picks', async () => {
    const pickModelFile = vi.fn(async () => '/home/me/ggml-small.bin');
    const { client, calls } = setup(undefined, { pickModelFile });
    renderRoute('/setup', client);
    const row = (await screen.findByText('Spraakherkenning')).closest('li')!;
    await userEvent.click(within(row).getByRole('button', { name: /Bestand kiezen/ }));
    await waitFor(() =>
      expect(calls).toContainEqual({
        method: 'POST',
        path: '/models/whisper-small/import',
        body: { path: '/home/me/ggml-small.bin' },
      }),
    );
  });

  it('can be skipped, and practice is reachable immediately', async () => {
    const { client } = setup();
    renderRoute('/setup', client);
    await userEvent.click(await screen.findByRole('button', { name: 'Nu overslaan' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Oefenen' })).toBeInTheDocument();
  });

  it('lets the learner continue to practice while a download runs', async () => {
    const { client } = setup([{ ...llm, state: 'downloading', progress: 0.1 }, small, base]);
    renderRoute('/setup', client);
    await userEvent.click(await screen.findByRole('button', { name: 'Verder naar oefenen' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Oefenen' })).toBeInTheDocument();
  });

  it('has no axe violations', async () => {
    const { client } = setup();
    const { container } = renderRoute('/setup', client);
    await screen.findByText('Uitleg bij fouten');
    expect(await axe(container)).toHaveNoViolations();
  });
});
