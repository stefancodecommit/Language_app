/** T040 — the vocabulary recall exercise: keyboard, accessible name, language, review mark, axe. */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import type { ExerciseView, SessionView } from '@langapp/shared';
import { Exercise } from '../src/components/exercises/Exercise.js';
import '../src/i18n/index.js';
import { fakeApi, renderRoute } from './utils.js';

const recall: ExerciseView = {
  id: 'nl-es.A1.familie.v.001',
  skill: 'writing',
  type: 'recall',
  instruction: 'Wat is het Spaans voor “de familie”?',
  prompt: {},
  isReview: true,
};

describe('Recall', () => {
  it('names the input after the question and is answered with the keyboard', async () => {
    const user = userEvent.setup();
    const onAnswer = vi.fn();
    const { container } = render(
      <Exercise
        exercise={recall}
        level="A1"
        targetLang="es"
        targetName="Spaans"
        speechAvailable={false}
        onSpeech={vi.fn()}
        onAnswer={onAnswer}
        onSkip={vi.fn()}
      />,
    );
    const input = screen.getByRole('textbox', { name: 'Wat is het Spaans voor “de familie”?' });
    expect(input).toHaveAttribute('lang', 'es');
    expect(screen.getByText(/Schrijf het lidwoord/)).toBeInTheDocument();
    await user.tab();
    expect(input).toHaveFocus();
    await user.keyboard('la familia{Enter}');
    expect(onAnswer).toHaveBeenCalledWith('la familia');
    expect(await axe(container)).toHaveNoViolations();
  });

  it('is marked as a repeated word, not as an earlier mistake', async () => {
    const session: SessionView = {
      sessionId: 's1',
      courseId: 'nl-es',
      level: 'A1',
      exercises: [recall],
      attempts: [],
    };
    const { client } = fakeApi({
      'GET /sessions/s1': () => session,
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
    renderRoute('/session/s1', client);
    expect(await screen.findByText('Herhaling: een woord dat je hebt geleerd')).toBeInTheDocument();
    expect(screen.queryByText(/ging eerder mis/)).not.toBeInTheDocument();
  });
});
