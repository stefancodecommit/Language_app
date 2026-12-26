/**
 * Placement test (T083; US2, FR-012–FR-015). Shows the block and question number and the elapsed
 * time — never a countdown — and can be paused at any moment (WCAG 2.2.1). Feedback only says
 * right or wrong. Every answer is saved by the server, so leaving and coming back resumes.
 */
import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Button } from 'react-aria-components';
import { Link, useNavigate, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import {
  CourseSummary,
  LearnerProfileView,
  PlacementAnswerResponse,
  PlacementView,
  type ExerciseView,
  type PlacementBlock,
  type Result,
  type SkipReason,
} from '@langapp/shared';
import { ApiError } from '../api/client.js';
import { useApi } from '../api/context.js';
import { PageTitle } from '../components/PageTitle.js';
import { Exercise } from '../components/exercises/Exercise.js';
import { contentUrl, targetLangOf } from '../lib/course.js';
import { formatDuration } from '../lib/format.js';

const ICON: Record<Result, string> = { correct: '✓', almost: '≈', incorrect: '✗', skipped: '→' };

type Answer =
  | { kind: 'text'; exerciseId: string; response: string }
  | { kind: 'speech'; exerciseId: string; wav: Blob }
  | { kind: 'skip'; exerciseId: string; reason: SkipReason };

export function Placement() {
  const { t } = useTranslation();
  const { id = '' } = useParams();
  const api = useApi();
  const navigate = useNavigate();

  const test = useQuery({
    queryKey: ['placement', id],
    queryFn: () => api.get(`/placement/${id}`, PlacementView),
    refetchOnMount: 'always',
    refetchOnWindowFocus: false,
    retry: false,
  });
  const profile = useQuery({
    queryKey: ['profile'],
    queryFn: () => api.get('/profile', LearnerProfileView),
    // A model may finish downloading while the learner practises (R12): check again.
    refetchInterval: (q) => (q.state.data?.features.speech === 'unavailable' ? 5000 : false),
  });
  const courses = useQuery({
    queryKey: ['courses'],
    queryFn: () => api.get('/courses', z.array(CourseSummary)),
  });

  const [block, setBlock] = useState<PlacementBlock | null>(null);
  const [answered, setAnswered] = useState<number | null>(null);
  const [shown, setShown] = useState<PlacementAnswerResponse | null>(null);
  const [paused, setPaused] = useState(false);
  const [triesLeft, setTriesLeft] = useState<number | undefined>();
  const [speechOff, setSpeechOff] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const [sinceLoadMs, setSinceLoadMs] = useState(0);
  const activeMs = useRef(0);
  const nextRef = useRef<HTMLButtonElement>(null);
  const resumeRef = useRef<HTMLButtonElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);

  const data = test.data;
  const currentBlock = block ?? data?.block ?? null;
  const index = answered ?? data?.answeredInBlock ?? 0;
  const current: ExerciseView | undefined = currentBlock?.exercises[index];

  useEffect(() => {
    if (data?.status === 'completed') void navigate(`/placement/${id}/result`, { replace: true });
  }, [data?.status, id, navigate]);

  // Elapsed time: counted only while the test is visible and not paused. Shown, never enforced.
  useEffect(() => {
    if (!data || paused) return;
    const timer = window.setInterval(() => {
      activeMs.current += 1000;
      setSinceLoadMs((ms) => ms + 1000);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [data, paused]);

  const submit = useMutation({
    mutationFn: async (a: Answer) => {
      const base = `/placement/${id}`;
      const ms = activeMs.current;
      if (a.kind === 'text') {
        return api.post(`${base}/answers`, PlacementAnswerResponse, {
          exerciseId: a.exerciseId,
          response: a.response,
          activeMs: ms,
        });
      }
      if (a.kind === 'skip') {
        return api.post(`${base}/skip`, PlacementAnswerResponse, {
          exerciseId: a.exerciseId,
          reason: a.reason,
          activeMs: ms,
        });
      }
      const form = new FormData();
      form.append('exerciseId', a.exerciseId);
      form.append('activeMs', String(ms));
      form.append('audio', a.wav, 'answer.wav');
      return api.post(`${base}/answers/speech`, PlacementAnswerResponse, form);
    },
    onSuccess: (res) => {
      activeMs.current = 0;
      setShown(res);
      setTriesLeft(undefined);
    },
    onError: (err, answer) => {
      if (err instanceof ApiError && err.code === 'speech_uncertain') {
        activeMs.current = 0;
        setTriesLeft(Number(err.details?.triesLeft ?? 0));
      } else if (
        (err instanceof ApiError && err.code === 'feature_unavailable') ||
        // Recognition itself failed (e.g. a broken model): offer to skip, like when it is missing.
        (answer.kind === 'speech' && (!(err instanceof ApiError) || err.code === 'internal'))
      ) {
        setSpeechOff(true);
      } else if (err instanceof ApiError && err.code === 'conflict') {
        setBlock(null);
        setAnswered(null);
        void test.refetch();
      }
    },
  });

  useEffect(() => {
    if (shown) nextRef.current?.focus();
  }, [shown]);
  useEffect(() => {
    if (paused) resumeRef.current?.focus();
    else if (moved.current) headingRef.current?.focus();
  }, [paused]);
  useEffect(() => {
    if (!shown && current && moved.current) headingRef.current?.focus();
  }, [shown, current]);

  if (test.isLoading) {
    return (
      <>
        <PageTitle>{t('placement.title')}</PageTitle>
        <p>{t('app.loading')}</p>
      </>
    );
  }
  if (!data) {
    return (
      <>
        <PageTitle>{t('placement.title')}</PageTitle>
        <p role="alert">
          {test.error instanceof ApiError && test.error.code === 'not_found'
            ? t('placement.notFound')
            : (test.error?.message ?? t('errors.unexpected'))}
        </p>
        <Link to="/">{t('session.backHome')}</Link>
      </>
    );
  }

  const targetLang = targetLangOf(data.courseId);
  const course = courses.data?.find((c) => c.id === data.courseId);
  const targetDir = course?.scriptDirection ?? 'ltr';
  const targetName = course?.name;
  const speechAvailable = !speechOff && profile.data?.features.speech === 'on';
  const audioUrl = (e: ExerciseView) =>
    e.prompt.audio ? contentUrl(api.bridge.apiBase, data.courseId, e.prompt.audio) : undefined;

  const next = () => {
    if (!shown) return;
    moved.current = true;
    const n = shown.next;
    setShown(null);
    if (n.kind === 'completed') {
      void navigate(`/placement/${id}/result`);
    } else if (n.kind === 'block') {
      setBlock(n.block);
      setAnswered(0);
      setAnnouncement(t('placement.blockStarted', { block: n.block.number }));
    } else {
      setAnswered(index + 1);
    }
  };

  return (
    <>
      <PageTitle>{t('placement.title')}</PageTitle>
      <p className="note">{t('placement.intro')}</p>
      {(data.answeredInBlock > 0 || (data.block?.number ?? 1) > 1) &&
        answered === null &&
        block === null && <p className="note">{t('placement.resumed')}</p>}

      {currentBlock && (
        <div className="placement-status">
          <p>
            {t('placement.position', {
              block: currentBlock.number,
              max: data.maxBlocks,
              question: Math.min(index + 1, currentBlock.exercises.length),
              total: currentBlock.exercises.length,
            })}
          </p>
          {currentBlock.kind === 'chapter-probe' && <p>{t('placement.chapterProbe')}</p>}
          <p className="hint">
            {t('placement.elapsed', { time: formatDuration(data.elapsedMs + sinceLoadMs) })}
          </p>
        </div>
      )}
      <p role="status" className="live">
        {announcement}
      </p>

      {paused ? (
        <div className="paused">
          <p>{t('placement.paused')}</p>
          <div className="actions">
            <Button
              ref={resumeRef}
              className="react-aria-Button primary"
              onPress={() => setPaused(false)}
            >
              {t('placement.resume')}
            </Button>
            <Link to="/">{t('placement.later')}</Link>
          </div>
        </div>
      ) : (
        <>
          {current && (
            <article className="exercise-card" key={current.id} data-exercise-id={current.id}>
              <h2 ref={headingRef} tabIndex={-1} className="exercise-skill">
                {t(`skills.${current.skill}`)}
              </h2>
              <Exercise
                exercise={current}
                level={currentBlock!.level}
                targetLang={targetLang}
                targetDir={targetDir}
                targetName={targetName}
                audioUrl={audioUrl(current)}
                disabled={Boolean(shown) || submit.isPending}
                onAnswer={(response) =>
                  submit.mutate({ kind: 'text', exerciseId: current.id, response })
                }
                onSkip={(reason) => submit.mutate({ kind: 'skip', exerciseId: current.id, reason })}
                speechAvailable={speechAvailable}
                triesLeft={triesLeft}
                busy={submit.isPending}
                onSpeech={(wav) => submit.mutate({ kind: 'speech', exerciseId: current.id, wav })}
              />
            </article>
          )}

          {submit.error &&
            !(submit.error instanceof ApiError && submit.error.code === 'speech_uncertain') && (
              <p role="alert">{submit.error.message}</p>
            )}

          {shown && (
            <div className={`feedback feedback-${shown.feedback.result}`}>
              <p role="status" className="feedback-result">
                <span className="feedback-icon" aria-hidden="true">
                  {ICON[shown.feedback.result]}
                </span>{' '}
                <strong>{t(`placement.result.${shown.feedback.result}`)}</strong>
              </p>
            </div>
          )}

          <div className="actions">
            {shown && (
              <Button ref={nextRef} className="react-aria-Button primary" onPress={next}>
                {t('placement.next')}
              </Button>
            )}
            <Button onPress={() => setPaused(true)}>{t('placement.pause')}</Button>
          </div>
        </>
      )}
    </>
  );
}
