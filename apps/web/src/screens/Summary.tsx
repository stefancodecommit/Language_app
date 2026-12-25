/**
 * Session summary (T071; FR-019, US1 scenario 4): overall score and score per skill, as text and
 * as an accessible bar list (React Aria Meter). Completing is idempotent on the server, so this
 * screen can be reloaded.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Button } from 'react-aria-components';
import { Link, useNavigate, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { LearnerProfileView, SessionSummary, SessionView, type Level } from '@langapp/shared';
import { useApi } from '../api/context.js';
import { PageTitle } from '../components/PageTitle.js';
import { SkillScores } from '../components/SkillScores.js';
import { ChapterResult } from '../components/ChapterResult.js';

export function Summary() {
  const { t } = useTranslation();
  const { id = '' } = useParams();
  const api = useApi();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const session = useQuery({
    queryKey: ['session', id],
    queryFn: () => api.get(`/sessions/${id}`, SessionView),
    retry: false,
  });
  const summary = useQuery({
    queryKey: ['summary', id],
    queryFn: () => api.post(`/sessions/${id}/complete`, SessionSummary),
    staleTime: Infinity,
    retry: false,
  });
  const [levelDone, setLevelDone] = useState<Level | 'declined' | null>(null);
  const levelUp = useMutation({
    mutationFn: (level: Level) =>
      api.put(`/profile/courses/${session.data!.courseId}/level`, LearnerProfileView, { level }),
    onSuccess: (p, level) => {
      queryClient.setQueryData(['profile'], p);
      setLevelDone(level);
    },
  });
  const again = useMutation({
    mutationFn: async () => {
      const s = session.data!;
      // A chapter round starts another round of the same chapter (002).
      const next =
        s.kind === 'chapter' && s.chapterId
          ? await api.post(`/chapters/${s.chapterId}/sessions`, SessionView)
          : await api.post(`/courses/${s.courseId}/sessions`, SessionView, { level: s.level });
      queryClient.setQueryData(['session', next.sessionId], next);
      void navigate(`/session/${next.sessionId}`);
    },
  });

  const score = summary.data?.score;
  return (
    <>
      <PageTitle>{t('summary.title')}</PageTitle>
      {summary.isLoading && <p>{t('app.loading')}</p>}
      {summary.error && <p role="alert">{summary.error.message}</p>}
      {score && (
        <>
          <p className="overall">{t('summary.overall', { percent: score.overall })}</p>
          <h2>{t('summary.perSkill')}</h2>
          {summary.data?.chapter && <ChapterResult result={summary.data.chapter} />}
          <SkillScores scores={score.perSkill} emptyLabel={t('summary.notPractised')} />
          {summary.data!.reviewAccuracy !== null && (
            <p>{t('summary.review', { percent: summary.data!.reviewAccuracy })}</p>
          )}
        </>
      )}
      {summary.data?.levelUpSuggested && summary.data.nextLevel && session.data && !levelDone && (
        <section className="level-up" aria-labelledby="level-up-title">
          <h2 id="level-up-title">{t('summary.levelUpTitle', { next: summary.data.nextLevel })}</h2>
          <p>
            {t('summary.levelUpText', { level: session.data.level, next: summary.data.nextLevel })}
          </p>
          {levelUp.error && <p role="alert">{levelUp.error.message}</p>}
          <div className="actions">
            <Button
              className="react-aria-Button primary"
              onPress={() => levelUp.mutate(summary.data!.nextLevel!)}
              isDisabled={levelUp.isPending}
            >
              {t('summary.levelUpAccept', { next: summary.data.nextLevel })}
            </Button>
            <Button onPress={() => setLevelDone('declined')}>
              {t('summary.levelUpDecline', { level: session.data.level })}
            </Button>
          </div>
        </section>
      )}
      <p role="status" className="live">
        {levelDone && levelDone !== 'declined'
          ? t('summary.levelChanged', { level: levelDone })
          : ''}
      </p>
      {again.error && <p role="alert">{again.error.message}</p>}
      <div className="actions">
        {session.data && score && (
          <Button
            className="react-aria-Button primary"
            onPress={() => again.mutate()}
            isDisabled={again.isPending}
          >
            {t('summary.again')}
          </Button>
        )}
        <Link to="/">{t('summary.home')}</Link>
      </div>
    </>
  );
}
