/**
 * Course overview (002 T035; US2, FR-008, FR-009): every CEFR level with its chapters and their
 * status — as text and an icon, never colour only — and the recommended next step.
 */
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import {
  CourseOverview as CourseOverviewSchema,
  CourseSummary,
  type ChapterSummary,
} from '@langapp/shared';
import { useApi } from '../api/context.js';
import { PageTitle } from '../components/PageTitle.js';

const STATUS_ICON: Record<ChapterSummary['status'], string> = {
  finished: '✓',
  'in-progress': '◐',
  'not-started': '○',
  skipped: '↷',
};

export function ChapterStatusText({ chapter }: { chapter: ChapterSummary }) {
  const { t } = useTranslation();
  return (
    <span className={`chapter-status status-${chapter.status}`}>
      <span aria-hidden="true">{STATUS_ICON[chapter.status]} </span>
      {chapter.status === 'finished'
        ? t('overview.status.finished', { percent: chapter.bestScore ?? 0 })
        : chapter.status === 'in-progress' && chapter.bestScore !== null
          ? t('overview.status.inProgressScore', { percent: chapter.bestScore })
          : t(`overview.status.${chapter.status}`)}
    </span>
  );
}

export function CourseOverview() {
  const { t } = useTranslation();
  const { courseId = '' } = useParams();
  const api = useApi();
  const courses = useQuery({
    queryKey: ['courses'],
    queryFn: () => api.get('/courses', z.array(CourseSummary)),
  });
  const overview = useQuery({
    queryKey: ['chapters', courseId],
    queryFn: () => api.get(`/courses/${courseId}/chapters`, CourseOverviewSchema),
    refetchOnMount: 'always',
  });
  const name = courses.data?.find((c) => c.id === courseId)?.name ?? courseId;
  const o = overview.data;
  const next = o?.levels.flatMap((l) => l.chapters).find((c) => c.id === o.nextChapterId);

  return (
    <>
      <PageTitle>{t('overview.title', { course: name })}</PageTitle>
      {overview.isLoading && <p>{t('app.loading')}</p>}
      {overview.error && <p role="alert">{overview.error.message}</p>}
      {o && (
        <>
          <div className="actions">
            {next ? (
              <Link className="button-link primary" to={`/chapters/${next.id}`}>
                {t('overview.continue', { number: next.number, title: next.title })}
              </Link>
            ) : (
              <p>{t('overview.allDone')}</p>
            )}
          </div>
          {o.levels.map((level) => (
            <section
              key={level.level}
              aria-labelledby={`level-${level.level}`}
              className="overview-level"
            >
              <h2 id={`level-${level.level}`}>{t(`home.levelNames.${level.level}`)}</h2>
              {level.available ? (
                <>
                  <p className="hint">
                    {t('overview.finishedCount', {
                      finished: level.finished,
                      total: level.chapters.length,
                    })}
                  </p>
                  <ol className="chapter-list plain">
                    {level.chapters.map((c) => (
                      <li
                        key={c.id}
                        className={c.id === o.nextChapterId ? 'chapter next-step' : 'chapter'}
                      >
                        <Link to={`/chapters/${c.id}`}>
                          {t('chapter.title', { number: c.number, title: c.title })}
                        </Link>
                        {c.concept && (
                          <>
                            {' · '}
                            <span className="hint">{t('overview.concept')}</span>
                          </>
                        )}
                        {c.aiChecked && (
                          <>
                            {' · '}
                            <span className="hint">{t('overview.aiChecked')}</span>
                          </>
                        )}
                        <br />
                        <ChapterStatusText chapter={c} />
                        {c.id === o.nextChapterId && (
                          <strong className="next-label">
                            {' · '}
                            <span aria-hidden="true">→ </span>
                            {t('overview.nextStep')}
                          </strong>
                        )}
                      </li>
                    ))}
                  </ol>
                </>
              ) : (
                <p className="hint">{t('overview.notAvailable')}</p>
              )}
            </section>
          ))}
          <p>
            <Link to={`/courses/${courseId}/sources`}>{t('sources.title')}</Link>
          </p>
        </>
      )}
    </>
  );
}
