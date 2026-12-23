/**
 * Say the answer aloud (FR-010). The model audio is the answer itself, so it is offered in the
 * feedback after answering rather than here (active recall).
 */
import { Button } from 'react-aria-components';
import { useTranslation } from 'react-i18next';
import { Recorder, type RecorderDeps } from '../Recorder.js';
import { Instruction, PromptMaterial } from './common.js';
import type { ExerciseProps } from './types.js';

export function Speak(
  props: ExerciseProps & {
    speechAvailable: boolean;
    onSpeech: (wav: Blob) => void;
    /** Set after uncertain recognition (spec edge case: max 3 tries). */
    triesLeft?: number | undefined;
    busy?: boolean;
    recorderDeps?: RecorderDeps;
  },
) {
  const { t } = useTranslation();
  const { exercise: e } = props;
  return (
    <div className="exercise exercise-speak">
      <Instruction>{e.instruction}</Instruction>
      <PromptMaterial {...props} withAudio={false} />
      {e.prompt.text && (
        <p className="prompt-text" lang="nl">
          {e.prompt.text}
        </p>
      )}
      {props.disabled ? null : props.speechAvailable ? (
        <>
          {props.triesLeft !== undefined && (
            <p role="alert" className="retry">
              {t('exercise.retry', { count: props.triesLeft })}
            </p>
          )}
          <Recorder
            onRecorded={props.onSpeech}
            onSkip={props.onSkip}
            isDisabled={props.busy ?? false}
            {...(props.recorderDeps ? { deps: props.recorderDeps } : {})}
          />
        </>
      ) : (
        <>
          <p className="note">{t('exercise.speechUnavailable')}</p>
          <div className="actions">
            <Button onPress={() => props.onSkip('speech-unavailable')}>
              {t('exercise.skipSpeech')}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
