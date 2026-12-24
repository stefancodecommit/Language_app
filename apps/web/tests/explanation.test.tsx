/** T089 — the explanation panel: only for mistakes, streamed politely, expected answer stays. */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import type { AttemptFeedback } from '@langapp/shared';
import { ApiProvider } from '../src/api/context.js';
import { Feedback } from '../src/components/Feedback.js';
import { fakeApi, FakeHttpError } from './utils.js';
import '../src/i18n/index.js';

const fb = (over: Partial<AttemptFeedback> = {}): AttemptFeedback => ({
  exerciseId: 'nl-es.A1.w.0001',
  result: 'incorrect',
  points: 0,
  response: 'yo es estudiante',
  expected: 'Soy estudiante.',
  alsoAcceptable: ['Yo soy estudiante.'],
  closest: 'Soy estudiante.',
  diff: { category: 'wrong-word', positions: [0] },
  explanationAvailable: true,
  ...over,
});

/** A server-sent event stream as the local server sends it. */
function sse(events: unknown[]) {
  const enc = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const e of events) controller.enqueue(enc.encode(`data: ${JSON.stringify(e)}\n\n`));
      controller.close();
    },
  });
  return new Response(body, { headers: { 'Content-Type': 'text/event-stream' } });
}

function renderFeedback(feedback: AttemptFeedback, handler: () => unknown) {
  const { client, calls } = fakeApi({ 'POST /sessions/s1/attempts/0/explanation': handler });
  const view = render(
    <QueryClientProvider client={new QueryClient()}>
      <ApiProvider client={client}>
        <Feedback
          feedback={feedback}
          targetLang="es"
          explanation={{ sessionId: 's1', attemptIndex: 0 }}
        />
      </ApiProvider>
    </QueryClientProvider>,
  );
  return { ...view, calls };
}

describe('ExplanationPanel', () => {
  it('streams the explanation into a polite live region below the expected answer', async () => {
    const user = userEvent.setup();
    const { container, calls } = renderFeedback(fb(), () =>
      sse([
        { delta: 'Je gebruikte "es", ' },
        { delta: 'maar bij "yo" hoort "soy". ' },
        { delta: 'Het juiste antwoord is Soy estudiante.' },
        { done: true },
      ]),
    );
    expect(await axe(container)).toHaveNoViolations();
    await user.click(screen.getByRole('button', { name: 'Leg uit' }));

    const region = await screen.findByRole('region', { name: 'Uitleg' });
    expect(await screen.findByText(/bij "yo" hoort "soy"/)).toBeInTheDocument();
    const live = region.querySelector('[aria-live="polite"]')!;
    expect(live).toHaveTextContent('Je gebruikte "es", maar bij "yo" hoort "soy".');
    expect(live).toHaveAttribute('aria-busy', 'false');
    expect(screen.getByText(/kan fouten bevatten/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Leg uit' })).not.toBeInTheDocument();
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(1);

    // The content's expected answer is shown above the AI text, separately.
    const expected = screen.getByText('Juiste antwoord:');
    expect(
      expected.compareDocumentPosition(region) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(await axe(container)).toHaveNoViolations();
  });

  it('is offered only for incorrect and almost-correct answers', () => {
    const { unmount } = renderFeedback(fb({ result: 'almost', points: 5 }), () => sse([]));
    expect(screen.getByRole('button', { name: 'Leg uit' })).toBeInTheDocument();
    unmount();
    const c = renderFeedback(
      fb({ result: 'correct', points: 10, explanationAvailable: false }),
      () => sse([]),
    );
    expect(screen.queryByRole('button', { name: 'Leg uit' })).not.toBeInTheDocument();
    c.unmount();
    renderFeedback(fb({ result: 'skipped', points: 0, explanationAvailable: false }), () =>
      sse([]),
    );
    expect(screen.queryByRole('button', { name: 'Leg uit' })).not.toBeInTheDocument();
  });

  it('says clearly when explanations are not available, and keeps the answer visible', async () => {
    renderFeedback(fb({ explanationAvailable: false }), () => sse([]));
    expect(screen.queryByRole('button', { name: 'Leg uit' })).not.toBeInTheDocument();
    expect(screen.getByText(/Uitleg bij fouten is nu niet beschikbaar/)).toBeInTheDocument();
    expect(screen.getByText('Juiste antwoord:').nextElementSibling).toHaveTextContent(
      /^Soy .*estudiante\.$/,
    );
  });

  it('shows the server message when the explanation fails or becomes unavailable', async () => {
    const user = userEvent.setup();
    renderFeedback(fb(), () => {
      throw new FakeHttpError(
        503,
        'feature_unavailable',
        'Uitleg bij fouten is nu niet beschikbaar.',
      );
    });
    await user.click(screen.getByRole('button', { name: 'Leg uit' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('niet beschikbaar');
  });

  it('shows an error that arrives during the stream, keeping the text so far', async () => {
    const user = userEvent.setup();
    renderFeedback(fb(), () =>
      sse([
        { delta: 'Begin van de uitleg ' },
        { error: { code: 'internal', message: 'De uitleg kon niet worden gemaakt.' } },
      ]),
    );
    await user.click(screen.getByRole('button', { name: 'Leg uit' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'De uitleg kon niet worden gemaakt.',
    );
    expect(screen.getByText(/Begin van de uitleg/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Opnieuw proberen' })).toBeInTheDocument();
  });
});
