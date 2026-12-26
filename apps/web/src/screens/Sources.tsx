/**
 * "Bronnen" (002 T067; FR-024): reused lesson material with author, licence and chapters, and the
 * licences of the software, voices and models. Links open in the browser (desktop main.ts).
 */
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { CourseOverview, CourseSources, CourseSummary } from '@langapp/shared';
import { useApi } from '../api/context.js';
import { PageTitle } from '../components/PageTitle.js';
import { licenceInfo } from '../lib/licence.js';

type Entry = { name: string; author?: string | undefined; url: string; licence: string };

function External({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer">
      {children}
    </a>
  );
}

function SourceItem({ entry, children }: { entry: Entry; children?: ReactNode }) {
  const { t } = useTranslation();
  const licence = licenceInfo(entry.licence);
  return (
    <li>
      <External href={entry.url}>{entry.name}</External>
      {entry.author && ` (${entry.author})`}
      {' · '}
      {t('sources.licence')}{' '}
      {licence.url ? <External href={licence.url}>{licence.label}</External> : licence.label}
      {children}
    </li>
  );
}

export function Sources() {
  const { t } = useTranslation();
  const { courseId = '' } = useParams();
  const api = useApi();
  const courses = useQuery({
    queryKey: ['courses'],
    queryFn: () => api.get('/courses', z.array(CourseSummary)),
  });
  const overview = useQuery({
    queryKey: ['chapters', courseId],
    queryFn: () => api.get(`/courses/${courseId}/chapters`, CourseOverview),
  });
  const sources = useQuery({
    queryKey: ['sources', courseId],
    queryFn: () => api.get(`/courses/${courseId}/sources`, CourseSources),
  });
  const name = courses.data?.find((c) => c.id === courseId)?.name ?? courseId;
  const titles = new Map(
    overview.data?.levels.flatMap((l) =>
      l.chapters.map(
        (c) =>
          [
            c.id,
            t('sources.chapter', { level: l.level, number: c.number, title: c.title }),
          ] as const,
      ),
    ),
  );
  const s = sources.data;

  return (
    <>
      <PageTitle>{t('sources.title')}</PageTitle>
      <p>
        <Link to={`/courses/${courseId}`}>{t('overview.link')}</Link>
      </p>
      {sources.isLoading && <p>{t('app.loading')}</p>}
      {sources.error && <p role="alert">{sources.error.message}</p>}
      {s && (
        <>
          <p className="hint">{t('sources.intro')}</p>
          <section aria-labelledby="sources-content">
            <h2 id="sources-content">{t('sources.content', { course: name })}</h2>
            {s.content.length ? (
              <ul>
                {s.content.map((c) => (
                  <SourceItem key={`${c.name} ${c.author} ${c.url} ${c.licence}`} entry={c}>
                    <br />
                    <span className="hint">
                      {t('sources.usedIn', {
                        chapters: c.chapters.map((id) => titles.get(id) ?? id).join('; '),
                      })}
                    </span>
                  </SourceItem>
                ))}
              </ul>
            ) : (
              <p>{t('sources.none')}</p>
            )}
          </section>
          {(['software', 'voice', 'model'] as const).map((kind) => (
            <section key={kind} aria-labelledby={`sources-${kind}`}>
              <h2 id={`sources-${kind}`}>{t(`sources.kinds.${kind}`)}</h2>
              <ul>
                {s.software
                  .filter((x) => x.kind === kind)
                  .map((x) => (
                    <SourceItem key={x.name} entry={x} />
                  ))}
              </ul>
            </section>
          ))}
        </>
      )}
    </>
  );
}
