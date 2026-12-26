/** Recall a chapter word: the Dutch meaning is given, the learner types the word (002 FR-014). */
import { useTranslation } from 'react-i18next';
import { AnswerInput } from './common.js';
import type { ExerciseProps } from './types.js';

export function Recall(props: ExerciseProps) {
  const { t } = useTranslation();
  return (
    <div className="exercise exercise-recall">
      <p className="note">{t('exercise.recallHint')}</p>
      <AnswerInput {...props} label={props.exercise.instruction} />
    </div>
  );
}
