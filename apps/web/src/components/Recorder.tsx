/**
 * Records a spoken answer (T067; FR-010, research R5). One button starts and stops the
 * recording, so keyboard focus stays put; the recording never leaves the computer — it goes to
 * the local server only. When the microphone cannot be used, the learner can skip.
 */
import { useEffect, useRef, useState } from 'react';
import { Button } from 'react-aria-components';
import { useTranslation } from 'react-i18next';
import type { SkipReason } from '@langapp/shared';
import { blobToWav } from '../lib/wav.js';

type RecorderLike = { start(): void; stop(): void };

export type RecorderDeps = {
  getUserMedia: () => Promise<MediaStream>;
  createRecorder: (stream: MediaStream, handlers: { onStop: (blob: Blob) => void }) => RecorderLike;
  toWav: (blob: Blob) => Promise<Blob>;
};

export const browserRecorderDeps: RecorderDeps = {
  getUserMedia: () =>
    navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
    }),
  createRecorder: (stream, { onStop }) => {
    const chunks: Blob[] = [];
    const r = new MediaRecorder(stream);
    r.ondataavailable = (e) => chunks.push(e.data);
    r.onstop = () => onStop(new Blob(chunks, { type: r.mimeType }));
    return r;
  },
  toWav: blobToWav,
};

/** Recordings stop by themselves after this long. */
const MAX_RECORDING_MS = 15_000;

type State = 'idle' | 'recording' | 'processing' | 'denied';

export function Recorder(props: {
  onRecorded: (wav: Blob) => void;
  onSkip: (reason: SkipReason) => void;
  isDisabled?: boolean;
  deps?: RecorderDeps;
}) {
  const { t } = useTranslation();
  const deps = props.deps ?? browserRecorderDeps;
  const [state, setState] = useState<State>('idle');
  const active = useRef<{ recorder: RecorderLike; stream: MediaStream; timer: number } | null>(
    null,
  );

  const release = () => {
    const a = active.current;
    if (!a) return;
    window.clearTimeout(a.timer);
    a.stream.getTracks().forEach((track) => track.stop());
    active.current = null;
  };
  useEffect(() => release, []);

  const start = async () => {
    let stream: MediaStream;
    try {
      stream = await deps.getUserMedia();
    } catch {
      setState('denied');
      return;
    }
    const recorder = deps.createRecorder(stream, {
      onStop: (blob) => {
        release();
        setState('processing');
        deps
          .toWav(blob)
          .then((wav) => props.onRecorded(wav))
          .catch(() => setState('denied'))
          .finally(() => setState((s) => (s === 'processing' ? 'idle' : s)));
      },
    });
    const timer = window.setTimeout(() => recorder.stop(), MAX_RECORDING_MS);
    active.current = { recorder, stream, timer };
    recorder.start();
    setState('recording');
  };

  const stop = () => active.current?.recorder.stop();

  return (
    <div className="recorder">
      {state === 'denied' ? (
        <>
          <p role="alert">{t('exercise.micDenied')}</p>
          <div className="actions">
            <Button onPress={() => props.onSkip('no-microphone')}>{t('exercise.skipNoMic')}</Button>
          </div>
        </>
      ) : (
        <div className="actions">
          <Button
            className={
              state === 'recording' ? 'react-aria-Button recording' : 'react-aria-Button primary'
            }
            isDisabled={props.isDisabled || state === 'processing'}
            onPress={() => (state === 'recording' ? stop() : void start())}
          >
            {state === 'recording' ? t('exercise.stop') : t('exercise.record')}
          </Button>
        </div>
      )}
      <p role="status" className="live">
        {state === 'recording'
          ? t('exercise.recording')
          : state === 'processing'
            ? t('exercise.processing')
            : ''}
      </p>
    </div>
  );
}
