/** Listen and write down what you hear; the audio can be replayed. */
import { useTranslation } from 'react-i18next';
import { AnswerInput, Instruction, PromptMaterial } from './common.js';
import type { ExerciseProps } from './types.js';

export function Dictation(props: ExerciseProps) {
  const { t } = useTranslation();
  return (
    <div className="exercise exercise-dictation">
      <Instruction>{props.exercise.instruction}</Instruction>
      <PromptMaterial {...props} />
      <AnswerInput {...props} label={t('exercise.whatYouHear')} />
    </div>
  );
}
