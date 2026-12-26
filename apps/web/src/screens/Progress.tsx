/**
 * Progress overview per course (T112; FR-020, FR-021, US4 scenarios 1 and 4): current level,
 * score trend (chart and table), per-skill scores, weak grammar topics, reviews and placements.
 */
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Label, Radio, RadioGroup } from 'react-aria-components';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import {
  CourseProgress,
  CourseSummary,
  LearnerProfileView,
  PlacementHistory,
} from '@langapp/shared';
import { useApi } from '../api/context.js';
import { PageTitle } from '../components/PageTitle.js';
import { ScoreTrend } from '../components/ScoreTrend.js';
import { SkillScores } from '../components/SkillScores.js';
import { formatDate } from '../lib/format.js';
import { tagLabel } from '../lib/tags.js';

const CourseList = z.array(CourseSummary);

export function Progress() {
  const { t } = useTranslation();
  const api = useApi();
  const [chosen, setChosen] = useState<string | null>(null);
  const courses = useQuery({
    queryKey: ['courses'],
    queryFn: () => api.get('/courses', CourseList),
  });
  const profile = useQuery({
    queryKey: ['profile'],
    queryFn: () => api.get('/profile', LearnerProfileView),
  });
  const list = courses.data ?? [];
  const courseId =
    chosen ??
    (list.some((c) => c.id === profile.data?.activeCourseId)
      ? profile.data!.activeCourseId
      : null) ??
    list[0]?.id ??
    null;
  const course = list.find((c) => c.id === courseId);

  const progress = useQuery({
    queryKey: ['progress', courseId],
    queryFn: () => api.get(`/courses/${courseId}/progress`, CourseProgress),
    enabled: Boolean(courseId),
    refetchOnMount: 'always',
  });
  const placement = useQuery({
    queryKey: ['placement-history', courseId],
    queryFn: () => api.get(`/courses/${courseId}/placement`, PlacementHistory),
    enabled: Boolean(courseId),
  });

  const p = progress.data;
  return (
    <>
      <PageTitle>{t('progress.title')}</PageTitle>
      {(courses.isLoading || progress.isLoading) && <p>{t('app.loading')}</p>}
      {(courses.error ?? progress.error) && (
        <p role="alert">{(courses.error ?? progress.error)!.message}</p>
      )}

      {list.length > 1 && (
        <RadioGroup
          value={courseId}
          onChange={setChosen}
          orientation="horizontal"
          className="choices"
        >
          <Label className="question">{t('progress.course')}</Label>
          {list.map((c) => (
            <Radio key={c.id} value={c.id}>
              {c.name}
            </Radio>
          ))}
        </RadioGroup>
      )}

      {p && course && (
        <>
          <p className="overall">
            {p.currentLevel
              ? t('progress.currentLevel', { level: t(`home.levelNames.${p.currentLevel}`) })
              : t('progress.noLevel')}
          </p>

          {p.sessions.length === 0 ? (
            <p>
              {t('progress.empty', { course: course.name })}{' '}
              <Link to="/">{t('progress.toPractice')}</Link>
            </p>
          ) : (
            <>
              <section aria-labelledby="trend-title">
                <h2 id="trend-title">{t('progress.trend')}</h2>
                <ScoreTrend sessions={p.sessions} />
              </section>
              <section aria-labelledby="skills-title">
                <h2 id="skills-title">{t('progress.perSkill')}</h2>
                <SkillScores scores={p.perSkill} emptyLabel={t('progress.notPractised')} />
              </section>
              <section aria-labelledby="weak-title">
                <h2 id="weak-title">{t('progress.weak')}</h2>
                {p.weakTags.length ? (
                  <ul>
                    {p.weakTags.map((w) => (
                      <li key={w.tag}>
                        {t('progress.weakItem', {
                          tag: tagLabel(w.tag),
                          rate: w.errorRate,
                          count: w.attempts,
                        })}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>{t('progress.noWeak')}</p>
                )}
              </section>
            </>
          )}

          <section aria-labelledby="review-title">
            <h2 id="review-title">{t('progress.review')}</h2>
            <p>
              {p.reviewItems
                ? t('progress.due', { count: p.dueReviews, total: p.reviewItems })
                : t('progress.noReviews')}
            </p>
            {p.reviewAccuracy !== null && (
              <p>{t('progress.reviewAccuracy', { percent: p.reviewAccuracy })}</p>
            )}
            {p.explainedReviewAccuracy !== null && (
              <p>{t('progress.explainedAccuracy', { percent: p.explainedReviewAccuracy })}</p>
            )}
            {p.vocabularyFirstReviewAccuracy !== null && (
              <>
                <p>{t('progress.wordAccuracy', { percent: p.vocabularyFirstReviewAccuracy })}</p>
                <ul>
                  {p.vocabularyByChapter.map((c) => (
                    <li key={c.chapterId}>
                      {t('progress.wordAccuracyChapter', {
                        number: c.number,
                        title: c.title,
                        percent: c.accuracy,
                      })}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>

          <section aria-labelledby="placement-title">
            <h2 id="placement-title">{t('progress.placements')}</h2>
            {placement.data?.results.length ? (
              <ul>
                {placement.data.results.map((r) => (
                  <li key={r.testId}>
                    {r.chosenLevel
                      ? t('progress.placementItem', {
                          date: formatDate(r.completedAt),
                          recommended: r.recommendedLevel,
                          chosen: r.chosenLevel,
                        })
                      : t('progress.placementItemOpen', {
                          date: formatDate(r.completedAt),
                          recommended: r.recommendedLevel,
                        })}
                  </li>
                ))}
              </ul>
            ) : (
              <p>{t('progress.noPlacements')}</p>
            )}
          </section>
        </>
      )}
    </>
  );
}
