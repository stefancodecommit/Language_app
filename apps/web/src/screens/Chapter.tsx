/**
 * A chapter (002 T025; US1): its goal, then four tabs — Uitleg (grammar), Woorden (vocabulary),
 * Tekst (text or dialogue) and Oefenen (start a chapter round). Showing a lesson tab marks that
 * part as opened (FR-010).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Button, Tab, TabList, TabPanel, Tabs, type Key } from 'react-aria-components';
import { Link, useNavigate, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import {
  ChapterProgressView,
  ChapterView,
  CourseOverview as CourseOverviewSchema,
  CourseSummary,
  LESSON_PARTS,
  SessionView,
  type LessonPart,
} from '@langapp/shared';
import { ApiError } from '../api/client.js';
import { useApi } from '../api/context.js';
import { LessonBlocks } from '../components/LessonBlocks.js';
import { LessonText } from '../components/LessonText.js';
import { PageTitle } from '../components/PageTitle.js';
import { VocabularyList } from '../components/VocabularyList.js';
import { contentUrl, targetLangOf } from '../lib/course.js';

type TabId = LessonPart | 'exercises';

export function Chapter() {
  const { t } = useTranslation();
  const { chapterId = '' } = useParams();
  const api = useApi();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<TabId>('grammar');
  const opening = useRef(new Set<LessonPart>());

  const chapter = useQuery({
    queryKey: ['chapter', chapterId],
    queryFn: () => api.get(`/chapters/${chapterId}`, ChapterView),
    refetchOnMount: 'always',
    retry: false,
  });
  const courses = useQuery({
    queryKey: ['courses'],
    queryFn: () => api.get('/courses', z.array(CourseSummary)),
  });
  const courseId = chapter.data?.courseId;
  const overview = useQuery({
    queryKey: ['chapters', courseId],
    queryFn: () => api.get(`/courses/${courseId}/chapters`, CourseOverviewSchema),
    enabled: Boolean(courseId),
  });

  const open = useMutation({
    mutationFn: (part: LessonPart) =>
      api.post(`/chapters/${chapterId}/parts/${part}/opened`, ChapterProgressView),
    onSuccess: (progress) =>
      queryClient.setQueryData<ChapterView>(['chapter', chapterId], (c) =>
        c ? { ...c, progress } : c,
      ),
  });
  const start = useMutation({
    mutationFn: () => api.post(`/chapters/${chapterId}/sessions`, SessionView),
    onSuccess: (session) => {
      queryClient.setQueryData(['session', session.sessionId], session);
      void navigate(`/session/${session.sessionId}`);
    },
  });

  const c = chapter.data;
  // Mark a lesson part as opened the first time its tab is shown.
  useEffect(() => {
    if (!c || tab === 'exercises' || c.progress.partsOpened[tab] || opening.current.has(tab))
      return;
    opening.current.add(tab);
    open.mutate(tab);
  }, [c, tab, open]);

  if (chapter.isLoading) {
    return (
      <>
        <PageTitle>{t('chapter.loadingTitle')}</PageTitle>
        <p>{t('app.loading')}</p>
      </>
    );
  }
  if (!c) {
    return (
      <>
        <PageTitle>{t('chapter.loadingTitle')}</PageTitle>
        <p role="alert">
          {chapter.error instanceof ApiError && chapter.error.code === 'not_found'
            ? t('chapter.notFound')
            : (chapter.error?.message ?? t('errors.unexpected'))}
        </p>
        <Link to="/">{t('session.backHome')}</Link>
      </>
    );
  }

  const course = courses.data?.find((x) => x.id === c.courseId);
  const target = {
    lang: targetLangOf(c.courseId),
    dir: course?.scriptDirection ?? ('ltr' as const),
  };
  const audioUrl = (path: string) => contentUrl(api.bridge.apiBase, c.courseId, path);
  const missing = LESSON_PARTS.filter((p) => !c.progress.partsOpened[p]);
  const finished = c.progress.status === 'finished';
  // Opened ahead of the recommended next step (FR-009): allowed, with a note.
  const order = overview.data?.levels.flatMap((l) => l.chapters) ?? [];
  const nextStep = order.find((x) => x.id === overview.data?.nextChapterId);
  const ahead =
    nextStep &&
    order.findIndex((x) => x.id === c.id) > order.findIndex((x) => x.id === nextStep.id);

  return (
    <>
      <PageTitle>{t('chapter.title', { number: c.number, title: c.title })}</PageTitle>
      <p className="hint">
        {t('chapter.level', { level: c.level })}
        {finished && (
          <>
            {' · '}
            <span className="chapter-done">
              <span aria-hidden="true">✓ </span>
              {t('chapter.finished')}
            </span>
          </>
        )}
      </p>
      {c.concept && <p className="concept-mark">{t('chapter.concept')}</p>}
      {c.aiChecked && <p className="concept-mark">{t('chapter.aiChecked')}</p>}
      {ahead && (
        <p role="note" className="ahead-note">
          {t('chapter.ahead', { number: nextStep.number, title: nextStep.title })}{' '}
          <Link to={`/chapters/${nextStep.id}`}>
            {t('chapter.toChapter', { number: nextStep.number, title: nextStep.title })}
          </Link>
        </p>
      )}
      <p className="chapter-goal">{c.goal}</p>

      <Tabs selectedKey={tab} onSelectionChange={(k: Key) => setTab(k as TabId)}>
        <TabList aria-label={t('chapter.parts')} className="chapter-tabs">
          <Tab id="grammar">{t('chapter.tab.grammar')}</Tab>
          <Tab id="vocabulary">{t('chapter.tab.vocabulary')}</Tab>
          <Tab id="text">{t('chapter.tab.text')}</Tab>
          <Tab id="exercises">{t('chapter.tab.exercises')}</Tab>
        </TabList>
        <TabPanel id="grammar">
          <h2>{c.lesson.grammar.title}</h2>
          <LessonBlocks blocks={c.lesson.grammar.blocks} target={target} audioUrl={audioUrl} />
        </TabPanel>
        <TabPanel id="vocabulary">
          <h2>{t('chapter.tab.vocabulary')}</h2>
          <VocabularyList words={c.lesson.vocabulary} target={target} audioUrl={audioUrl} />
        </TabPanel>
        <TabPanel id="text">
          <h2>{t('chapter.tab.text')}</h2>
          <LessonText text={c.lesson.text} target={target} audioUrl={audioUrl} />
        </TabPanel>
        <TabPanel id="exercises">
          <h2>{t('chapter.tab.exercises')}</h2>
          <p>{t('chapter.exerciseCount', { count: c.exerciseCount })}</p>
          {c.progress.bestScore !== null && (
            <p>{t('chapter.bestScore', { percent: c.progress.bestScore })}</p>
          )}
          {!finished && <p className="hint">{t('chapter.passRule')}</p>}
          {missing.length > 0 && (
            <p className="hint">
              {t('chapter.partsMissing', {
                parts: missing.map((p) => t(`chapter.tab.${p}`)).join(', '),
              })}
            </p>
          )}
          {start.error && <p role="alert">{start.error.message}</p>}
          <div className="actions">
            <Button
              className="react-aria-Button primary"
              onPress={() => start.mutate()}
              isDisabled={start.isPending}
            >
              {c.progress.sessions > 0 ? t('chapter.startAgain') : t('chapter.start')}
            </Button>
            {c.nextChapterId && (
              <Link to={`/chapters/${c.nextChapterId}`}>{t('chapter.next')}</Link>
            )}
          </div>
        </TabPanel>
      </Tabs>
    </>
  );
}
