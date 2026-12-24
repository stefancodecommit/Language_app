/** Building blocks shared by the exercise components. */
import { useId, useState, type FormEvent } from 'react';
import { Button, Input, Label, TextField } from 'react-aria-components';
import { useTranslation } from 'react-i18next';
import { AudioPlayer } from '../AudioPlayer.js';
import { showsReadingAid, type ExerciseProps } from './types.js';

export function Instruction({ id, children }: { id?: string; children: string }) {
  return (
    <p className="instruction" id={id}>
      {children}
    </p>
  );
}

/** Passage, reading aid and audio player, as far as the exercise has them. */
export function PromptMaterial(props: ExerciseProps & { withAudio?: boolean }) {
  const { t } = useTranslation();
  const { exercise: e } = props;
  return (
    <>
      {e.prompt.passage && (
        <blockquote className="passage" lang={props.targetLang} dir={props.targetDir ?? 'ltr'}>
          {e.prompt.passage}
        </blockquote>
      )}
      {e.readingAid && showsReadingAid(props.level) && (
        <p className="reading-aid">
          <span className="visually-hidden">{t('exercise.readingAid')}: </span>
          {e.readingAid}
        </p>
      )}
      {props.withAudio !== false && props.audioUrl && (
        <AudioPlayer src={props.audioUrl} onSkip={props.disabled ? undefined : props.onSkip} />
      )}
    </>
  );
}

/** A labelled text input in the target language, submitted with Enter or the check button. */
export function AnswerInput(props: ExerciseProps & { label: string }) {
  const { t } = useTranslation();
  const [value, setValue] = useState('');
  const submit = (ev: FormEvent) => {
    ev.preventDefault();
    if (!props.disabled) props.onAnswer(value);
  };
  return (
    <form onSubmit={submit} className="answer-form">
      <TextField value={value} onChange={setValue} isReadOnly={props.disabled}>
        <Label>{props.label}</Label>
        <Input
          lang={props.targetLang}
          dir={props.targetDir ?? 'ltr'}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          maxLength={500}
        />
      </TextField>
      {!props.disabled && (
        <Button type="submit" className="react-aria-Button primary">
          {t('exercise.check')}
        </Button>
      )}
    </form>
  );
}

export function useInstructionId() {
  return `instr-${useId()}`;
}
