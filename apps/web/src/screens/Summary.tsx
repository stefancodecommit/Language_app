/**
 * Session summary (T071; FR-019, US1 scenario 4): overall score and score per skill, as text and
 * as an accessible bar list (React Aria Meter). Completing is idempotent on the server, so this
 * screen can be reloaded.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from 'react-aria-components';
import { Link, useNavigate, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { SessionSummary, SessionView } from '@langapp/shared';
import { useApi } from '../api/context.js';
import { PageTitle } from '../components/PageTitle.js';
import { SkillScores } from '../components/SkillScores.js';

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
  const again = useMutation({
    mutationFn: async () => {
      const s = session.data!;
      const next = await api.post(`/courses/${s.courseId}/sessions`, SessionView, {
        level: s.level,
      });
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
          <SkillScores scores={score.perSkill} emptyLabel={t('summary.notPractised')} />
          {summary.data!.reviewAccuracy !== null && (
            <p>{t('summary.review', { percent: summary.data!.reviewAccuracy })}</p>
          )}
        </>
      )}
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
