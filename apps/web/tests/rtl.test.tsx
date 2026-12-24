/** T119 — a right-to-left course (data-model.md Course.scriptDirection = rtl). */
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import type {
  AttemptFeedback,
  CourseSummary,
  LearnerProfileView,
  SessionView,
} from '@langapp/shared';
import { fakeApi, renderRoute } from './utils.js';

const profile: LearnerProfileView = {
  uiLanguage: 'nl',
  activeCourseId: 'nl-ar',
  courses: [{ courseId: 'nl-ar', currentLevel: 'A1', startedAt: '2026-12-01T00:00:00.000Z' }],
  keepRecordings: false,
  setupSeen: true,
  features: { explanations: 'unavailable', speech: 'unavailable' },
  createdAt: '2026-12-01T00:00:00.000Z',
};
const courses: CourseSummary[] = [
  { id: 'nl-ar', name: 'Arabisch', levels: ['A1'], scriptDirection: 'rtl' },
];
const session: SessionView = {
  sessionId: 's1',
  courseId: 'nl-ar',
  level: 'A1',
  exercises: [
    {
      id: 'nl-ar.A1.r.0001',
      skill: 'reading',
      type: 'multiple-choice',
      instruction: 'Lees de tekst en beantwoord de vraag.',
      prompt: { passage: 'اسمي سارة.', text: 'Hoe heet zij?' },
      choices: ['سارة', 'مريم'],
      isReview: false,
    },
    {
      id: 'nl-ar.A1.w.0001',
      skill: 'writing',
      type: 'translate',
      instruction: 'Vertaal naar het Arabisch.',
      prompt: { text: 'Goedemorgen.' },
      isReview: false,
    },
  ],
  attempts: [],
};
const feedback: AttemptFeedback = {
  exerciseId: 'nl-ar.A1.r.0001',
  result: 'incorrect',
  points: 0,
  response: 'مريم',
  expected: 'سارة',
  alsoAcceptable: [],
  closest: 'سارة',
  diff: { category: 'other', positions: [] },
  explanationAvailable: false,
};

describe('right-to-left course', () => {
  it('renders target-language prompts, choices, answers and feedback right-to-left', async () => {
    const user = userEvent.setup();
    const { client } = fakeApi({
      'GET /sessions/s1': () => session,
      'GET /profile': () => profile,
      'GET /courses': () => courses,
      'POST /sessions/s1/answers': () => feedback,
    });
    const { container } = renderRoute('/session/s1', client);

    const passage = await screen.findByText('اسمي سارة.');
    expect(passage).toHaveAttribute('dir', 'rtl');
    expect(passage).toHaveAttribute('lang', 'ar');
    expect(screen.getByText('سارة').closest('label')).toHaveAttribute('dir', 'rtl');
    // The Dutch interface stays left-to-right.
    expect(
      screen.getByText('Lees de tekst en beantwoord de vraag.').closest('[dir="rtl"]'),
    ).toBeNull();
    expect(document.documentElement.dir).toBe('ltr');
    expect(await axe(container)).toHaveNoViolations();

    await user.click(screen.getByText('مريم'));
    await user.click(screen.getByRole('button', { name: 'Controleren' }));
    const expected = await screen.findByText('سارة', { selector: '.feedback-details span' });
    expect(expected).toHaveAttribute('dir', 'rtl');
    expect(screen.getByText('مريم', { selector: 'dd' })).toHaveAttribute('dir', 'rtl');

    await user.click(screen.getByRole('button', { name: 'Volgende oefening' }));
    const input = screen.getByRole('textbox', { name: /Jouw vertaling/ });
    expect(input).toHaveAttribute('dir', 'rtl');
    expect(input).toHaveAttribute('lang', 'ar');
    expect(screen.getByText('Goedemorgen.')).not.toHaveAttribute('dir', 'rtl');
  });
});
