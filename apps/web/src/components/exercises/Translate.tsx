/** Translate a Dutch sentence into the target language. */
import { useTranslation } from 'react-i18next';
import { AnswerInput, Instruction, PromptMaterial } from './common.js';
import type { ExerciseProps } from './types.js';

export function Translate(props: ExerciseProps) {
  const { t } = useTranslation();
  const { exercise: e } = props;
  return (
    <div className="exercise exercise-translate">
      <Instruction>{e.instruction}</Instruction>
      <PromptMaterial {...props} />
      {e.prompt.text && (
        <p className="prompt-text" lang="nl">
          {e.prompt.text}
        </p>
      )}
      <AnswerInput
        {...props}
        label={
          props.targetName
            ? t('exercise.yourTranslation', { language: props.targetName })
            : t('exercise.yourTranslationPlain')
        }
      />
    </div>
  );
}
