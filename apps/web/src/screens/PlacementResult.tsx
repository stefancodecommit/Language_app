/**
 * Placement result (T083; US2 scenarios 2 and 4, FR-014): one recommended level with a per-skill
 * indication; accept it or pick another level. Earlier results stay visible.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Button, Label, Radio, RadioGroup } from 'react-aria-components';
import { Link, useNavigate, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import {
  CourseSummary,
  PlacementHistory,
  PlacementResult as PlacementResultSchema,
  PlacementView,
  type Level,
} from '@langapp/shared';
import { useApi } from '../api/context.js';
import { PageTitle } from '../components/PageTitle.js';
import { SkillScores } from '../components/SkillScores.js';
import { formatDate, formatDuration } from '../lib/format.js';

const CourseList = z.array(CourseSummary);

export function PlacementResult() {
  const { t } = useTranslation();
  const { id = '' } = useParams();
  const api = useApi();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [choosing, setChoosing] = useState(false);
  const [other, setOther] = useState<Level | null>(null);

  const test = useQuery({
    queryKey: ['placement', id],
    queryFn: () => api.get(`/placement/${id}`, PlacementView),
    // The cache may still hold the test as it was when it started (no result yet).
    refetchOnMount: 'always',
    retry: false,
  });
  const courses = useQuery({
    queryKey: ['courses'],
    queryFn: () => api.get('/courses', CourseList),
  });
  const courseId = test.data?.courseId;
  const history = useQuery({
    queryKey: ['placement-history', courseId],
    queryFn: () => api.get(`/courses/${courseId}/placement`, PlacementHistory),
    enabled: Boolean(courseId),
  });

  const choose = useMutation({
    mutationFn: (level: Level) =>
      api.post(`/placement/${id}/choice`, PlacementResultSchema, { level }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['profile'] });
      await queryClient.invalidateQueries({ queryKey: ['placement-history'] });
      void navigate('/');
    },
  });

  const result = test.data?.result;
  const levels = courses.data?.find((c) => c.id === courseId)?.levels ?? [];
  const earlier = (history.data?.results ?? []).filter((r) => r.testId !== id);

  return (
    <>
      <PageTitle>{t('placementResult.title')}</PageTitle>
      {test.isLoading && <p>{t('app.loading')}</p>}
      {test.error && <p role="alert">{test.error.message}</p>}
      {result && (
        <>
          <p className="overall">
            {t('placementResult.recommended', {
              level: t(`home.levelNames.${result.recommendedLevel}`),
            })}
          </p>
          <h2>{t('placementResult.perSkill')}</h2>
          <SkillScores scores={result.perSkill} emptyLabel={t('placementResult.notTested')} />
          <p className="hint">
            {t('placementResult.duration', { time: formatDuration(result.elapsedMs) })}
          </p>
          {result.chosenLevel && (
            <p>{t('placementResult.chosen', { level: result.chosenLevel })}</p>
          )}

          {choose.error && <p role="alert">{choose.error.message}</p>}
          {choosing ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (other) choose.mutate(other);
              }}
            >
              <RadioGroup
                value={other}
                onChange={(v) => setOther(v as Level)}
                className="choices levels"
              >
                <Label className="question">{t('placementResult.chooseLabel')}</Label>
                {levels.map((l) => (
                  <Radio key={l} value={l}>
                    {t(`home.levelNames.${l}`)}
                  </Radio>
                ))}
              </RadioGroup>
              <div className="actions">
                <Button
                  type="submit"
                  className="react-aria-Button primary"
                  isDisabled={!other || choose.isPending}
                >
                  {t('placementResult.confirmChoice')}
                </Button>
              </div>
            </form>
          ) : (
            <div className="actions">
              <Button
                className="react-aria-Button primary"
                onPress={() => choose.mutate(result.recommendedLevel)}
                isDisabled={choose.isPending}
              >
                {t('placementResult.accept', { level: result.recommendedLevel })}
              </Button>
              <Button onPress={() => setChoosing(true)}>{t('placementResult.other')}</Button>
            </div>
          )}

          {earlier.length > 0 && (
            <section aria-labelledby="placement-history">
              <h2 id="placement-history">{t('placementResult.history')}</h2>
              <ul>
                {earlier.map((r) => (
                  <li key={r.testId}>
                    {t('placementResult.historyItem', {
                      date: formatDate(r.completedAt),
                      level: r.recommendedLevel,
                    })}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
      <p>
        <Link to="/">{t('placementResult.toPractice')}</Link>
      </p>
    </>
  );
}
