/**
 * A practice session (T070; US1). One exercise at a time with a progress indicator; feedback
 * after each answer; resumes where the learner left off. Speaking exercises can be skipped when
 * there is no microphone or no speech recognition, listening ones when audio does not play.
 */
import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Button, Label, ProgressBar } from 'react-aria-components';
import { Link, useNavigate, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  AttemptFeedback,
  LearnerProfileView,
  SessionView,
  type ExerciseView,
  type SkipReason,
} from '@langapp/shared';
import { ApiError } from '../api/client.js';
import { useApi } from '../api/context.js';
import { Feedback } from '../components/Feedback.js';
import { PageTitle } from '../components/PageTitle.js';
import { Dictation } from '../components/exercises/Dictation.js';
import { MultipleChoice } from '../components/exercises/MultipleChoice.js';
import { Speak } from '../components/exercises/Speak.js';
import { TextAnswer } from '../components/exercises/TextAnswer.js';
import { Translate } from '../components/exercises/Translate.js';
import type { ExerciseProps } from '../components/exercises/types.js';
import { contentUrl, targetLangOf } from '../lib/course.js';

type Answer =
  | { kind: 'text'; exerciseId: string; response: string }
  | { kind: 'speech'; exerciseId: string; wav: Blob }
  | { kind: 'skip'; exerciseId: string; reason: SkipReason };

export function Session() {
  const { t } = useTranslation();
  const { id = '' } = useParams();
  const api = useApi();
  const navigate = useNavigate();

  const session = useQuery({
    queryKey: ['session', id],
    queryFn: () => api.get(`/sessions/${id}`, SessionView),
    // Always fresh on opening (a resumed session has new attempts); never refetched mid-exercise.
    refetchOnMount: 'always',
    refetchOnWindowFocus: false,
    retry: false,
  });
  const profile = useQuery({
    queryKey: ['profile'],
    queryFn: () => api.get('/profile', LearnerProfileView),
  });

  const [answered, setAnswered] = useState<AttemptFeedback[] | null>(null);
  const [shown, setShown] = useState<AttemptFeedback | null>(null);
  const [triesLeft, setTriesLeft] = useState<number | undefined>();
  const [speechOff, setSpeechOff] = useState(false);
  const nextRef = useRef<HTMLButtonElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);

  const data = session.data;
  const attempts = answered ?? data?.attempts ?? [];
  const done = new Set(attempts.map((a) => a.exerciseId));
  const exercises = data?.exercises ?? [];
  const current: ExerciseView | undefined = shown
    ? exercises.find((e) => e.id === shown.exerciseId)
    : exercises.find((e) => !done.has(e.id));
  const position = current ? exercises.indexOf(current) : exercises.length;
  const finished = exercises.length > 0 && attempts.length >= exercises.length;

  const submit = useMutation({
    mutationFn: async (a: Answer) => {
      const base = `/sessions/${id}`;
      if (a.kind === 'text') {
        return api.post(`${base}/answers`, AttemptFeedback, {
          exerciseId: a.exerciseId,
          response: a.response,
        });
      }
      if (a.kind === 'skip') {
        return api.post(`${base}/skip`, AttemptFeedback, {
          exerciseId: a.exerciseId,
          reason: a.reason,
        });
      }
      const form = new FormData();
      form.append('exerciseId', a.exerciseId);
      form.append('audio', a.wav, 'answer.wav');
      return api.post(`${base}/answers/speech`, AttemptFeedback, form);
    },
    onSuccess: (fb) => {
      setAnswered([...attempts, fb]);
      setShown(fb);
      setTriesLeft(undefined);
    },
    onError: (err) => {
      if (err instanceof ApiError && err.code === 'speech_uncertain') {
        setTriesLeft(Number(err.details?.triesLeft ?? 0));
      } else if (err instanceof ApiError && err.code === 'feature_unavailable') {
        setSpeechOff(true);
      } else if (err instanceof ApiError && err.code === 'conflict') {
        setAnswered(null);
        void session.refetch();
      }
    },
  });

  // After an answer, focus moves to the "next" button; the result is announced by the live region.
  useEffect(() => {
    if (shown) nextRef.current?.focus();
  }, [shown]);
  // On a new exercise (not the first), focus its heading so screen readers start there.
  useEffect(() => {
    if (!shown && current && moved.current) headingRef.current?.focus();
  }, [shown, current]);

  if (session.isLoading) {
    return (
      <>
        <PageTitle>{t('session.title')}</PageTitle>
        <p>{t('app.loading')}</p>
      </>
    );
  }
  if (!data) {
    return (
      <>
        <PageTitle>{t('session.title')}</PageTitle>
        <p role="alert">
          {session.error instanceof ApiError && session.error.code === 'not_found'
            ? t('session.notFound')
            : (session.error?.message ?? t('errors.unexpected'))}
        </p>
        <Link to="/">{t('session.backHome')}</Link>
      </>
    );
  }

  const targetLang = targetLangOf(data.courseId);
  const audioUrl = (e: ExerciseView) =>
    e.prompt.audio ? contentUrl(api.bridge.apiBase, data.courseId, e.prompt.audio) : undefined;
  const speechAvailable = !speechOff && profile.data?.features.speech === 'on';
  const isLast = attempts.length >= exercises.length;
  const resumed = (data.resumedAt ?? 0) > 0 && answered === null;

  const next = () => {
    moved.current = true;
    setShown(null);
    if (isLast) void navigate(`/session/${id}/summary`);
  };

  const exerciseProps = (e: ExerciseView): ExerciseProps => ({
    exercise: e,
    level: data.level,
    targetLang,
    audioUrl: audioUrl(e),
    disabled: Boolean(shown) || submit.isPending,
    onAnswer: (response) => submit.mutate({ kind: 'text', exerciseId: e.id, response }),
    onSkip: (reason) => submit.mutate({ kind: 'skip', exerciseId: e.id, reason }),
  });

  return (
    <>
      <PageTitle>{t('session.title')}</PageTitle>
      <ProgressBar
        className="progress session-progress"
        value={Math.min(position + 1, exercises.length)}
        minValue={0}
        maxValue={exercises.length}
        valueLabel={t('session.progressValue', {
          current: Math.min(position + 1, exercises.length),
          total: exercises.length,
        })}
      >
        {({ percentage, valueText }) => (
          <>
            <div className="progress-label">
              <Label>{t('session.progressLabel')}</Label>
              <span>{valueText}</span>
            </div>
            <div className="bar" aria-hidden="true">
              <div className="fill" style={{ width: `${percentage}%` }} />
            </div>
          </>
        )}
      </ProgressBar>
      {resumed && <p className="note">{t('session.resumed')}</p>}

      {current && (
        <article className="exercise-card" key={current.id}>
          <h2 ref={headingRef} tabIndex={-1} className="exercise-skill">
            {t(`skills.${current.skill}`)}
          </h2>
          {current.type === 'multiple-choice' && <MultipleChoice {...exerciseProps(current)} />}
          {current.type === 'text-answer' && <TextAnswer {...exerciseProps(current)} />}
          {current.type === 'translate' && <Translate {...exerciseProps(current)} />}
          {current.type === 'dictation' && <Dictation {...exerciseProps(current)} />}
          {current.type === 'speak' && (
            <Speak
              {...exerciseProps(current)}
              speechAvailable={speechAvailable}
              triesLeft={triesLeft}
              busy={submit.isPending}
              onSpeech={(wav) => submit.mutate({ kind: 'speech', exerciseId: current.id, wav })}
            />
          )}
        </article>
      )}

      {submit.error &&
        !(submit.error instanceof ApiError && submit.error.code === 'speech_uncertain') && (
          <p role="alert">{submit.error.message}</p>
        )}

      {shown && current && (
        <>
          <Feedback
            feedback={shown}
            targetLang={targetLang}
            {...(current.skill === 'speaking' && audioUrl(current)
              ? { exampleAudioUrl: audioUrl(current) }
              : {})}
          />
          <div className="actions">
            <Button ref={nextRef} className="react-aria-Button primary" onPress={next}>
              {isLast ? t('session.finish') : t('session.next')}
            </Button>
          </div>
        </>
      )}

      {!shown && finished && (
        <div className="actions">
          <Button
            className="react-aria-Button primary"
            onPress={() => void navigate(`/session/${id}/summary`)}
          >
            {t('session.finish')}
          </Button>
        </div>
      )}
    </>
  );
}
