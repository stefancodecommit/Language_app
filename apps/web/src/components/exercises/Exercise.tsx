/** Renders the component for an exercise's type; used by practice sessions and placement. */
import { Dictation } from './Dictation.js';
import { MultipleChoice } from './MultipleChoice.js';
import { Recall } from './Recall.js';
import { Speak } from './Speak.js';
import { TextAnswer } from './TextAnswer.js';
import { Translate } from './Translate.js';
import type { ExerciseProps } from './types.js';

export function Exercise(
  props: ExerciseProps & {
    speechAvailable: boolean;
    onSpeech: (wav: Blob) => void;
    triesLeft?: number | undefined;
    busy?: boolean;
  },
) {
  const { speechAvailable, onSpeech, triesLeft, busy, ...base } = props;
  switch (props.exercise.type) {
    case 'multiple-choice':
      return <MultipleChoice {...base} />;
    case 'text-answer':
      return <TextAnswer {...base} />;
    case 'translate':
      return <Translate {...base} />;
    case 'dictation':
      return <Dictation {...base} />;
    case 'recall':
      return <Recall {...base} />;
    case 'speak':
      return (
        <Speak
          {...base}
          speechAvailable={speechAvailable}
          onSpeech={onSpeech}
          triesLeft={triesLeft}
          busy={busy ?? false}
        />
      );
  }
}
