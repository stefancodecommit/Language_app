/** Free text answer: a reading question about a passage, or a writing fill-in sentence. */
import { useTranslation } from 'react-i18next';
import { AnswerInput, Instruction, PromptMaterial } from './common.js';
import type { ExerciseProps } from './types.js';

export function TextAnswer(props: ExerciseProps) {
  const { t } = useTranslation();
  const { exercise: e } = props;
  // A writing prompt is a target-language sentence; a reading prompt is a Dutch question.
  const promptLang = e.skill === 'writing' ? props.targetLang : 'nl';
  return (
    <div className="exercise exercise-text">
      <Instruction>{e.instruction}</Instruction>
      <PromptMaterial {...props} />
      {e.prompt.text && (
        <p
          className="prompt-text"
          lang={promptLang}
          {...(e.skill === 'writing' ? { dir: props.targetDir ?? 'ltr' } : {})}
        >
          {e.prompt.text}
        </p>
      )}
      <AnswerInput {...props} label={t('exercise.yourAnswer')} />
    </div>
  );
}
