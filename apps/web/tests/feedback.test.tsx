/** T056 — feedback after an answer: text + icon, expected and alternatives, diff, transcript. */
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import type { AttemptFeedback } from '@langapp/shared';
import { Feedback } from '../src/components/Feedback.js';
import '../src/i18n/index.js';

const fb = (over: Partial<AttemptFeedback>): AttemptFeedback => ({
  exerciseId: 'nl-es.A1.w.0001',
  result: 'correct',
  points: 10,
  response: 'La casa es grande',
  expected: 'La casa es grande.',
  alsoAcceptable: [],
  closest: 'La casa es grande.',
  diff: { category: 'none', positions: [] },
  explanationAvailable: false,
  ...over,
});

describe('Feedback', () => {
  it('shows the result as text and an icon, not colour only, and announces it', async () => {
    const { container } = render(<Feedback feedback={fb({})} targetLang="es" />);
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('Goed!');
    expect(status).toHaveTextContent('10 punten');
    expect(container.querySelector('.feedback-icon')).toHaveAttribute('aria-hidden', 'true');
    expect(container.querySelector('.feedback-icon')?.textContent).toBeTruthy();
    expect(await axe(container)).toHaveNoViolations();
  });

  it('shows the expected answer and the also-acceptable answers', () => {
    render(
      <Feedback
        feedback={fb({
          result: 'incorrect',
          points: 0,
          response: 'El perro',
          alsoAcceptable: ['La casa es muy grande.'],
          diff: { category: 'other', positions: [] },
        })}
        targetLang="es"
      />,
    );
    expect(screen.getByRole('status')).toHaveTextContent('Niet goed');
    expect(screen.getByRole('status')).toHaveTextContent('0 punten');
    expect(screen.getByText('La casa es grande.')).toHaveAttribute('lang', 'es');
    expect(screen.getByText('El perro')).toBeInTheDocument();
    expect(screen.getByText('La casa es muy grande.')).toBeInTheDocument();
  });

  it('highlights an accent difference with text, not colour only', () => {
    const { container } = render(
      <Feedback
        feedback={fb({
          result: 'almost',
          points: 5,
          response: 'Buenos dias',
          expected: 'Buenos días',
          closest: 'Buenos días',
          diff: { category: 'accent', positions: [1] },
        })}
        targetLang="es"
      />,
    );
    expect(screen.getByRole('status')).toHaveTextContent('Bijna goed');
    expect(screen.getByRole('status')).toHaveTextContent('5 punten');
    expect(screen.getByText('Let op de accenten.')).toBeInTheDocument();
    const marks = container.querySelectorAll('mark');
    expect(marks).toHaveLength(1);
    expect(marks[0]).toHaveTextContent('días');
    expect(within(marks[0] as HTMLElement).getByText('(verschilt)')).toHaveClass('visually-hidden');
  });

  it('does not mark every word when nothing matches', () => {
    const { container } = render(
      <Feedback
        feedback={fb({
          result: 'incorrect',
          points: 0,
          response: 'La csa es grande',
          expected: 'Tengo dos hermanos.',
          closest: 'Tengo dos hermanos.',
          diff: { category: 'wrong-word', positions: [0, 1, 2] },
        })}
        targetLang="es"
      />,
    );
    expect(container.querySelectorAll('mark')).toHaveLength(0);
  });

  it('shows the transcript after answering and the recognised text for speaking', () => {
    render(
      <Feedback
        feedback={fb({
          response: 'Buenos días',
          recognisedText: 'Buenos días',
          transcript: 'Buenos días.',
        })}
        targetLang="es"
      />,
    );
    expect(screen.getByText('De app verstond:')).toBeInTheDocument();
    expect(screen.getByText('Tekst van de audio:')).toBeInTheDocument();
    expect(screen.getByText('Buenos días.', { selector: '.transcript' })).toBeInTheDocument();
  });

  it('says a skipped exercise does not count', () => {
    render(
      <Feedback feedback={fb({ result: 'skipped', points: 0, response: '' })} targetLang="es" />,
    );
    expect(screen.getByRole('status')).toHaveTextContent('Overgeslagen');
    expect(screen.getByText('Telt niet mee voor je score.')).toBeInTheDocument();
  });
});
