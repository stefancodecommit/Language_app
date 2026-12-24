/** US1 screens with a fake local API: choose course and level, practise, see the summary. */
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import type {
  AttemptFeedback,
  CourseSummary,
  LearnerProfileView,
  SessionView,
} from '@langapp/shared';
import { FakeHttpError, fakeApi, renderRoute } from './utils.js';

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
  { id: 'nl-es', name: 'Spaans', levels: ['A1', 'A2', 'B1'], scriptDirection: 'ltr' },
];
const session: SessionView = {
  sessionId: 's1',
  courseId: 'nl-es',
  level: 'A2',
  exercises: [
    {
      id: 'nl-es.A2.r.0001',
      skill: 'reading',
      type: 'multiple-choice',
      instruction: 'Lees de tekst en beantwoord de vraag.',
      prompt: { passage: 'Mañana va a llover.', text: 'Wat doet het weer morgen?' },
      choices: ['regenen', 'zon'],
      isReview: false,
    },
    {
      id: 'nl-es.A2.s.0001',
      skill: 'speaking',
      type: 'speak',
      instruction: 'Zeg in het Spaans: Dank je wel.',
      prompt: { text: 'Dank je wel.', audio: 'audio/A2/nl-es.A2.s.0001.ogg' },
      isReview: false,
    },
  ],
  attempts: [],
};
const feedback = (over: Partial<AttemptFeedback>): AttemptFeedback => ({
  exerciseId: 'nl-es.A2.r.0001',
  result: 'correct',
  points: 10,
  response: 'regenen',
  expected: 'regenen',
  alsoAcceptable: [],
  closest: 'regenen',
  diff: { category: 'none', positions: [] },
  explanationAvailable: false,
  ...over,
});

describe('practice screens', () => {
  it('chooses a level, starts a session and stores the choice', async () => {
    const user = userEvent.setup();
    const { client, calls } = fakeApi({
      'GET /courses': () => courses,
      'GET /profile': () => profile(),
      'GET /courses/nl-es/placement': () => ({ results: [], inProgress: null }),
      'PUT /profile/courses/nl-es/level': () => profile(),
      'PATCH /profile': () => profile({ activeCourseId: 'nl-es' }),
      'POST /courses/nl-es/sessions': () => session,
      'GET /sessions/s1': () => session,
    });
    const { container } = renderRoute('/', client);
    await user.click(await screen.findByRole('button', { name: 'Zelf een niveau kiezen' }));
    const levels = await screen.findByRole('radiogroup', { name: 'Niveau' });
    expect(within(levels).getAllByRole('radio')).toHaveLength(3);
    expect(within(levels).getByRole('radio', { name: 'A1 – Beginner' })).toBeChecked();
    expect(screen.getByText(/Begin bij A1/)).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();

    await user.click(within(levels).getByRole('radio', { name: 'A2 – Basis' }));
    await user.click(screen.getByRole('button', { name: 'Start oefensessie' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Oefensessie' }),
    ).toBeInTheDocument();
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual(
      expect.arrayContaining([
        'PUT /profile/courses/nl-es/level',
        'PATCH /profile',
        'POST /courses/nl-es/sessions',
      ]),
    );
    expect(calls.find((c) => c.method === 'POST')!.body).toEqual({ level: 'A2' });
  });

  it('runs a session: feedback, speech retry, skip, summary', async () => {
    const user = userEvent.setup();
    let speechCalls = 0;
    const { client } = fakeApi({
      'GET /profile': () => profile({ features: { explanations: 'unavailable', speech: 'on' } }),
      'GET /sessions/s1': () => session,
      'POST /sessions/s1/answers': () => feedback({}),
      'POST /sessions/s1/answers/speech': () => {
        speechCalls++;
        throw new FakeHttpError(422, 'speech_uncertain', 'Niet verstaan.', { triesLeft: 2 });
      },
      'POST /sessions/s1/skip': (body) => {
        expect(body).toEqual({ exerciseId: 'nl-es.A2.s.0001', reason: 'no-microphone' });
        return feedback({
          exerciseId: 'nl-es.A2.s.0001',
          result: 'skipped',
          points: 0,
          response: '',
        });
      },
      'POST /sessions/s1/complete': () => ({
        sessionId: 's1',
        score: {
          overall: 100,
          perSkill: { reading: 100, writing: null, listening: null, speaking: null },
        },
        reviewAccuracy: null,
        levelUpSuggested: false,
      }),
    });
    vi.stubGlobal('navigator', {
      ...navigator,
      mediaDevices: { getUserMedia: vi.fn(async () => ({ getTracks: () => [] })) },
    });
    class FakeMediaRecorder {
      mimeType = 'audio/webm';
      ondataavailable: ((e: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      start() {}
      stop() {
        this.ondataavailable?.({ data: new Blob(['x']) });
        this.onstop?.();
      }
    }
    vi.stubGlobal('MediaRecorder', FakeMediaRecorder);
    class FakeAudioContext {
      decodeAudioData = async () => ({
        numberOfChannels: 1,
        sampleRate: 16000,
        length: 16000,
        getChannelData: () => new Float32Array(16000),
      });
      close = async () => {};
    }
    vi.stubGlobal('AudioContext', FakeAudioContext);

    const { container } = renderRoute('/session/s1', client);
    expect(await screen.findByRole('progressbar', { name: 'Voortgang sessie' })).toHaveAttribute(
      'aria-valuetext',
      'Oefening 1 van 2',
    );
    expect(screen.getByRole('heading', { level: 2, name: 'Lezen' })).toBeInTheDocument();

    await user.click(screen.getByRole('radio', { name: 'regenen' }));
    await user.click(screen.getByRole('button', { name: 'Controleren' }));
    expect(await screen.findByRole('status', { name: '' })).toHaveTextContent('Goed!');
    const next = screen.getByRole('button', { name: 'Volgende oefening' });
    expect(next).toHaveFocus();
    expect(await axe(container)).toHaveNoViolations();
    await user.keyboard('{Enter}');

    expect(screen.getByRole('heading', { level: 2, name: 'Spreken' })).toHaveFocus();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuetext', 'Oefening 2 van 2');
    await user.click(screen.getByRole('button', { name: 'Opname starten' }));
    await user.click(await screen.findByRole('button', { name: 'Opname stoppen' }));
    expect(await screen.findByText(/nog 2 pogingen/)).toBeInTheDocument();
    expect(speechCalls).toBe(1);

    // The microphone stops working: skip instead.
    (navigator.mediaDevices.getUserMedia as ReturnType<typeof vi.fn>).mockRejectedValue(
      new Error('denied'),
    );
    await user.click(screen.getByRole('button', { name: 'Opname starten' }));
    await user.click(
      await screen.findByRole('button', { name: 'Oefening overslaan (geen microfoon)' }),
    );
    expect(await screen.findByText('Overgeslagen')).toBeInTheDocument();
    // The example audio is offered after a speaking exercise.
    expect(screen.getByText('Luister naar het voorbeeld')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Bekijk je resultaat' }));
    expect(await screen.findByText('Totaalscore: 100%')).toBeInTheDocument();
    expect(screen.getByRole('meter', { name: 'Lezen' })).toHaveAttribute('aria-valuenow', '100');
    expect(screen.getAllByText('niet geoefend')).toHaveLength(3);
    expect(await axe(container)).toHaveNoViolations();
    vi.unstubAllGlobals();
  });

  it('offers to skip a speaking exercise when speech recognition fails', async () => {
    const user = userEvent.setup();
    const speakOnly: SessionView = { ...session, exercises: [session.exercises[1]!] };
    const { client } = fakeApi({
      'GET /profile': () => profile({ features: { explanations: 'unavailable', speech: 'on' } }),
      'GET /sessions/s1': () => speakOnly,
      'POST /sessions/s1/answers/speech': () => {
        throw new FakeHttpError(500, 'internal', 'Er ging iets mis.');
      },
      'POST /sessions/s1/skip': (body) => {
        expect(body).toEqual({ exerciseId: 'nl-es.A2.s.0001', reason: 'speech-unavailable' });
        return feedback({
          exerciseId: 'nl-es.A2.s.0001',
          result: 'skipped',
          points: 0,
          response: '',
        });
      },
    });
    vi.stubGlobal('navigator', {
      ...navigator,
      mediaDevices: { getUserMedia: vi.fn(async () => ({ getTracks: () => [] })) },
    });
    vi.stubGlobal(
      'MediaRecorder',
      class {
        mimeType = 'audio/webm';
        ondataavailable: ((e: { data: Blob }) => void) | null = null;
        onstop: (() => void) | null = null;
        start() {}
        stop() {
          this.ondataavailable?.({ data: new Blob(['x']) });
          this.onstop?.();
        }
      },
    );
    vi.stubGlobal(
      'AudioContext',
      class {
        decodeAudioData = async () => ({
          numberOfChannels: 1,
          sampleRate: 16000,
          length: 16000,
          getChannelData: () => new Float32Array(16000),
        });
        close = async () => {};
      },
    );
    renderRoute('/session/s1', client);
    await user.click(await screen.findByRole('button', { name: 'Opname starten' }));
    await user.click(await screen.findByRole('button', { name: 'Opname stoppen' }));
    await user.click(await screen.findByRole('button', { name: 'Oefening overslaan' }));
    expect(await screen.findByText('Overgeslagen')).toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it('says so when the session does not exist', async () => {
    const { client } = fakeApi({ 'GET /profile': () => profile() });
    renderRoute('/session/nope', client);
    expect(await screen.findByRole('alert')).toHaveTextContent('bestaat niet');
  });
});
