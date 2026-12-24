/** Multiple choice (reading or listening). Arrow keys choose, Enter or the button checks. */
import { useState, type FormEvent } from 'react';
import { Button, Label, Radio, RadioGroup } from 'react-aria-components';
import { useTranslation } from 'react-i18next';
import { Instruction, PromptMaterial, useInstructionId } from './common.js';
import type { ExerciseProps } from './types.js';

export function MultipleChoice(props: ExerciseProps) {
  const { t } = useTranslation();
  const { exercise: e } = props;
  const [choice, setChoice] = useState<string | null>(null);
  const instructionId = useInstructionId();
  const submit = (ev: FormEvent) => {
    ev.preventDefault();
    if (choice !== null && !props.disabled) props.onAnswer(choice);
  };
  return (
    <form onSubmit={submit} className="exercise exercise-choice">
      <Instruction id={instructionId}>{e.instruction}</Instruction>
      <PromptMaterial {...props} />
      <RadioGroup
        value={choice}
        onChange={setChoice}
        isReadOnly={props.disabled}
        {...(e.prompt.text ? {} : { 'aria-labelledby': instructionId })}
        className="choices"
      >
        {e.prompt.text && <Label className="question">{e.prompt.text}</Label>}
        {(e.choices ?? []).map((c) => (
          <Radio key={c} value={c} lang={props.targetLang} dir={props.targetDir ?? 'ltr'}>
            {c}
          </Radio>
        ))}
      </RadioGroup>
      {!props.disabled && (
        <Button type="submit" className="react-aria-Button primary" isDisabled={choice === null}>
          {t('exercise.check')}
        </Button>
      )}
    </form>
  );
}
