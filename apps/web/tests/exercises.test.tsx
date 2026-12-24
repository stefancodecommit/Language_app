/** T055 — exercise components: keyboard-only use, accessible names, audio, reading aid, axe. */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import type { ExerciseView, Level } from '@langapp/shared';
import { MultipleChoice } from '../src/components/exercises/MultipleChoice.js';
import { TextAnswer } from '../src/components/exercises/TextAnswer.js';
import { Translate } from '../src/components/exercises/Translate.js';
import { Dictation } from '../src/components/exercises/Dictation.js';
import { Speak } from '../src/components/exercises/Speak.js';
import type { RecorderDeps } from '../src/components/Recorder.js';
import '../src/i18n/index.js';

const base = { isReview: false } as const;
const reading: ExerciseView = {
  ...base,
  id: 'nl-es.A1.r.0001',
  skill: 'reading',
  type: 'multiple-choice',
  instruction: 'Lees de tekst en beantwoord de vraag.',
  prompt: { passage: 'Tengo veinte años.', text: 'Hoe oud is Ana?' },
  choices: ['20', '12', '30'],
  readingAid: 'ten-go vein-te a-ños',
};
const fillIn: ExerciseView = {
  ...base,
  id: 'nl-es.A1.w.0004',
  skill: 'writing',
  type: 'text-answer',
  instruction: 'Vul de juiste vorm in.',
  prompt: { text: 'Yo ___ español. (hablar)' },
};
const translate: ExerciseView = {
  ...base,
  id: 'nl-es.A1.w.0001',
  skill: 'writing',
  type: 'translate',
  instruction: 'Vertaal naar het Spaans.',
  prompt: { text: 'Ik ben student.' },
};
const dictation: ExerciseView = {
  ...base,
  id: 'nl-es.A1.l.0002',
  skill: 'listening',
  type: 'dictation',
  instruction: 'Luister en schrijf op wat je hoort.',
  prompt: { audio: 'audio/A1/nl-es.A1.l.0002.ogg' },
};
const listeningChoice: ExerciseView = {
  ...base,
  id: 'nl-es.A1.l.0001',
  skill: 'listening',
  type: 'multiple-choice',
  instruction: 'Luister. Hoe laat is het?',
  prompt: { audio: 'audio/A1/nl-es.A1.l.0001.ogg' },
  choices: ['3:30', '3:15'],
};
const speak: ExerciseView = {
  ...base,
  id: 'nl-es.A1.s.0001',
  skill: 'speaking',
  type: 'speak',
  instruction: 'Zeg in het Spaans: Dank je wel.',
  prompt: { text: 'Dank je wel.', audio: 'audio/A1/nl-es.A1.s.0001.ogg' },
};

const props = (exercise: ExerciseView, level: Level = 'A1') => ({
  exercise,
  level,
  targetLang: 'es',
  targetName: 'Spaans',
  audioUrl: exercise.prompt.audio ? `/content/nl-es/${exercise.prompt.audio}` : undefined,
  onAnswer: vi.fn(),
  onSkip: vi.fn(),
});

beforeEach(() => {
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
});

describe('MultipleChoice', () => {
  it('can be answered with the keyboard only', async () => {
    const user = userEvent.setup();
    const p = props(reading);
    const { container } = render(<MultipleChoice {...p} />);
    expect(screen.getByText('Tengo veinte años.')).toHaveAttribute('lang', 'es');
    const group = screen.getByRole('radiogroup', { name: 'Hoe oud is Ana?' });
    expect(group).toBeInTheDocument();
    await user.tab();
    expect(screen.getByRole('radio', { name: '20' })).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('radio', { name: '12' })).toBeChecked();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Controleren' })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(p.onAnswer).toHaveBeenCalledWith('12');
    expect(await axe(container)).toHaveNoViolations();
  });

  it('shows the reading aid at A1–A2 only', () => {
    const { unmount } = render(<MultipleChoice {...props(reading, 'A2')} />);
    expect(screen.getByText('ten-go vein-te a-ños')).toBeInTheDocument();
    unmount();
    render(<MultipleChoice {...props(reading, 'B1')} />);
    expect(screen.queryByText('ten-go vein-te a-ños')).not.toBeInTheDocument();
  });

  it('has an audio replay button for listening', async () => {
    const user = userEvent.setup();
    const { container } = render(<MultipleChoice {...props(listeningChoice)} />);
    await user.click(screen.getByRole('button', { name: 'Audio afspelen' }));
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Opnieuw afspelen' })).toBeInTheDocument();
    expect(
      screen.getByRole('radiogroup', { name: 'Luister. Hoe laat is het?' }),
    ).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it('offers to skip when the audio cannot be played', async () => {
    const user = userEvent.setup();
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockRejectedValue(new Error('no audio'));
    const p = props(listeningChoice);
    render(<MultipleChoice {...p} />);
    await user.click(screen.getByRole('button', { name: 'Audio afspelen' }));
    expect(await screen.findByText('De audio kan niet worden afgespeeld.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Oefening overslaan (geen audio)' }));
    expect(p.onSkip).toHaveBeenCalledWith('no-audio');
  });
});

describe('TextAnswer', () => {
  it('is submitted with Enter and labels the input', async () => {
    const user = userEvent.setup();
    const p = props(fillIn);
    const { container } = render(<TextAnswer {...p} />);
    const input = screen.getByRole('textbox', { name: 'Jouw antwoord' });
    expect(input).toHaveAttribute('lang', 'es');
    await user.tab();
    expect(input).toHaveFocus();
    await user.keyboard('hablo{Enter}');
    expect(p.onAnswer).toHaveBeenCalledWith('hablo');
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe('Translate', () => {
  it('shows the Dutch sentence and takes a Spanish translation', async () => {
    const user = userEvent.setup();
    const p = props(translate);
    const { container } = render(<Translate {...p} />);
    expect(screen.getByText('Ik ben student.')).toHaveAttribute('lang', 'nl');
    await user.type(
      screen.getByRole('textbox', { name: 'Jouw vertaling in het Spaans' }),
      'Soy estudiante.',
    );
    await user.click(screen.getByRole('button', { name: 'Controleren' }));
    expect(p.onAnswer).toHaveBeenCalledWith('Soy estudiante.');
    expect(await axe(container)).toHaveNoViolations();
  });

  it('cannot be changed once answered', () => {
    render(<Translate {...props(translate)} disabled />);
    expect(screen.getByRole('textbox', { name: 'Jouw vertaling in het Spaans' })).toHaveAttribute(
      'readonly',
    );
    expect(screen.queryByRole('button', { name: 'Controleren' })).not.toBeInTheDocument();
  });
});

describe('Dictation', () => {
  it('plays the audio and takes what was heard', async () => {
    const user = userEvent.setup();
    const p = props(dictation);
    const { container } = render(<Dictation {...p} />);
    await user.tab();
    expect(screen.getByRole('button', { name: 'Audio afspelen' })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalled();
    await user.tab();
    await user.keyboard('Me llamo Carlos{Enter}');
    expect(p.onAnswer).toHaveBeenCalledWith('Me llamo Carlos');
    expect(screen.getByRole('textbox', { name: 'Wat je hoort' })).toHaveAttribute('lang', 'es');
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe('Speak', () => {
  const deps: RecorderDeps = {
    getUserMedia: async () => ({ getTracks: () => [] }) as unknown as MediaStream,
    createRecorder: (_s, h) => ({
      start: () => {},
      stop: () => h.onStop(new Blob(['x'])),
    }),
    toWav: async () => new Blob(['RIFF'], { type: 'audio/wav' }),
  };

  it('records an answer with the keyboard', async () => {
    const user = userEvent.setup();
    const onSpeech = vi.fn();
    const { container } = render(
      <Speak {...props(speak)} speechAvailable onSpeech={onSpeech} recorderDeps={deps} />,
    );
    expect(screen.getByText('Dank je wel.')).toHaveAttribute('lang', 'nl');
    // The model audio is the answer, so it is offered only in the feedback.
    expect(screen.queryByRole('button', { name: 'Audio afspelen' })).not.toBeInTheDocument();
    await user.tab();
    await user.keyboard('{Enter}');
    await user.keyboard('{Enter}');
    await vi.waitFor(() => expect(onSpeech).toHaveBeenCalledTimes(1));
    expect(await axe(container)).toHaveNoViolations();
  });

  it('tells how many tries are left after uncertain recognition', () => {
    render(
      <Speak
        {...props(speak)}
        speechAvailable
        onSpeech={vi.fn()}
        triesLeft={2}
        recorderDeps={deps}
      />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('nog 2 pogingen');
  });

  it('offers to skip when speech recognition is not installed', async () => {
    const user = userEvent.setup();
    const p = props(speak);
    render(<Speak {...p} speechAvailable={false} onSpeech={vi.fn()} recorderDeps={deps} />);
    expect(screen.queryByRole('button', { name: 'Opname starten' })).not.toBeInTheDocument();
    expect(screen.getByText(/Spraakherkenning is nog niet geïnstalleerd/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Oefening overslaan' }));
    expect(p.onSkip).toHaveBeenCalledWith('speech-unavailable');
  });
});
