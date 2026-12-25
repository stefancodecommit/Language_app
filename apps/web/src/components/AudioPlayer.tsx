/**
 * Plays model audio and lets the learner replay it (T067; FR-011). If the audio cannot be played,
 * the learner can skip the exercise (it then does not count, research R6).
 */
import { useRef, useState } from 'react';
import { Button } from 'react-aria-components';
import { useTranslation } from 'react-i18next';
import type { SkipReason } from '@langapp/shared';

export function AudioPlayer(props: {
  src: string;
  onSkip?: (reason: SkipReason) => void;
  /** Accessible name when a page has several players, e.g. "Uitspraak van la madre afspelen". */
  label?: string;
  /** Short visible text; must be part of `label` (WCAG 2.5.3). */
  visibleLabel?: string;
}) {
  const { t } = useTranslation();
  const ref = useRef<HTMLAudioElement>(null);
  const [played, setPlayed] = useState(false);
  const [failed, setFailed] = useState(false);

  const play = async () => {
    const audio = ref.current;
    if (!audio) return;
    try {
      audio.currentTime = 0;
    } catch {
      // Not seekable yet; it plays from the start anyway.
    }
    try {
      await audio.play();
      setPlayed(true);
    } catch {
      setFailed(true);
    }
  };

  return (
    <div className="audio-player">
      {/* The transcript is the answer, so it is shown in the feedback after answering instead of
          as captions (data-model.md Exercise.transcript). The element has no visible controls. */}
      {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
      <audio ref={ref} src={props.src} preload="none" onError={() => setFailed(true)} />
      <Button onPress={() => void play()} {...(props.label ? { 'aria-label': props.label } : {})}>
        <span aria-hidden="true">▶ </span>
        {props.visibleLabel ?? (played ? t('exercise.replay') : t('exercise.play'))}
      </Button>
      {failed && (
        <>
          <p role="alert">{t('exercise.audioFailed')}</p>
          {props.onSkip && (
            <Button onPress={() => props.onSkip!('no-audio')}>{t('exercise.skipNoAudio')}</Button>
          )}
        </>
      )}
    </div>
  );
}
