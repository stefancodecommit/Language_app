/**
 * Course and level choice (T066, T084; FR-001, FR-014, US1 scenario 1, US2 scenario 1). Shows the
 * installed courses and only the levels that have content. A course not yet started offers the
 * placement test or a start at A1; an unfinished placement test can be resumed or restarted.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Button, Label, Radio, RadioGroup } from 'react-aria-components';
import { Link, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import {
  CourseOverview,
  CourseSummary,
  LearnerProfileView,
  PlacementHistory,
  PlacementView,
  SessionView,
  type Level,
} from '@langapp/shared';
import { useApi } from '../api/context.js';
import { PageTitle } from '../components/PageTitle.js';

const CourseList = z.array(CourseSummary);

export function CourseSelect() {
  const { t } = useTranslation();
  const api = useApi();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const courses = useQuery({
    queryKey: ['courses'],
    queryFn: () => api.get('/courses', CourseList),
  });
  const profile = useQuery({
    queryKey: ['profile'],
    queryFn: () => api.get('/profile', LearnerProfileView),
  });
  const [chosenCourse, setChosenCourse] = useState<string | null>(null);
  const [chosenLevel, setChosenLevel] = useState<Level | null>(null);
  const [ownLevel, setOwnLevel] = useState(false);

  const list = courses.data ?? [];
  const courseId =
    chosenCourse ??
    (list.some((c) => c.id === profile.data?.activeCourseId)
      ? profile.data!.activeCourseId
      : null) ??
    list[0]?.id ??
    null;
  const course = list.find((c) => c.id === courseId);
  const entry = profile.data?.courses.find((c) => c.courseId === courseId);
  const fallbackLevel =
    entry?.currentLevel && course?.levels.includes(entry.currentLevel)
      ? entry.currentLevel
      : course?.levels.includes('A1')
        ? 'A1'
        : course?.levels[0];
  const chosen = chosenLevel && course?.levels.includes(chosenLevel) ? chosenLevel : fallbackLevel;

  const placement = useQuery({
    queryKey: ['placement-history', courseId],
    queryFn: () => api.get(`/courses/${courseId}/placement`, PlacementHistory),
    enabled: Boolean(courseId),
  });
  const openTest = placement.data?.inProgress ?? null;

  // Courses with chapters (002): the next chapter is the main way forward.
  const overview = useQuery({
    queryKey: ['chapters', courseId],
    queryFn: () => api.get(`/courses/${courseId}/chapters`, CourseOverview),
    enabled: Boolean(courseId),
    retry: false,
  });
  const chapterList = overview.data?.levels.flatMap((l) => l.chapters) ?? [];
  const hasChapters = chapterList.length > 0;
  // Without a chosen level a course is new, unless the learner started through the overview.
  const isNew = !entry?.currentLevel && chapterList.every((c) => c.status === 'not-started');
  const nextChapter = chapterList.find((c) => c.id === overview.data?.nextChapterId);
  const firstChapter = chapterList[0];
  const firstLevel = overview.data?.levels.find((l) => l.available)?.level;

  const startChapterOne = useMutation({
    mutationFn: async () => {
      if (!courseId || !firstChapter || !firstLevel) return;
      await api.put(`/profile/courses/${courseId}/level`, LearnerProfileView, {
        level: firstLevel,
      });
      if (profile.data?.activeCourseId !== courseId) {
        await api.patch('/profile', LearnerProfileView, { activeCourseId: courseId });
      }
      void queryClient.invalidateQueries({ queryKey: ['profile'] });
      void navigate(`/chapters/${firstChapter.id}`);
    },
  });

  const startPlacement = useMutation({
    mutationFn: async (opts: { restart: boolean }) => {
      if (!courseId) return;
      if (opts.restart && openTest) await api.delete(`/placement/${openTest.testId}`);
      const test = await api.post(`/courses/${courseId}/placement`, PlacementView);
      void queryClient.invalidateQueries({ queryKey: ['placement-history'] });
      queryClient.setQueryData(['placement', test.testId], test);
      void navigate(`/placement/${test.testId}`);
    },
  });

  const start = useMutation({
    mutationFn: async (override?: Level) => {
      const level = override ?? chosen;
      if (!courseId || !level) return;
      if (entry?.currentLevel !== level) {
        await api.put(`/profile/courses/${courseId}/level`, LearnerProfileView, { level });
      }
      if (profile.data?.activeCourseId !== courseId) {
        await api.patch('/profile', LearnerProfileView, { activeCourseId: courseId });
      }
      const session = await api.post(`/courses/${courseId}/sessions`, SessionView, { level });
      // The level and active course changed on the server.
      void queryClient.invalidateQueries({ queryKey: ['profile'] });
      queryClient.setQueryData(['session', session.sessionId], session);
      void navigate(`/session/${session.sessionId}`);
    },
  });

  if (courses.isLoading || profile.isLoading) {
    return (
      <>
        <PageTitle>{t('home.title')}</PageTitle>
        <p>{t('app.loading')}</p>
      </>
    );
  }

  return (
    <>
      <PageTitle>{t('home.title')}</PageTitle>
      {(courses.error || profile.error) && (
        <p role="alert">{(courses.error ?? profile.error)!.message}</p>
      )}
      {list.length === 0 && !courses.error ? (
        <p>{t('home.noCourses')}</p>
      ) : (
        <form
          className="course-select"
          onSubmit={(e) => {
            e.preventDefault();
            start.mutate(undefined);
          }}
        >
          <RadioGroup
            value={courseId}
            onChange={(v) => {
              setChosenCourse(v);
              setChosenLevel(null);
              setOwnLevel(false);
            }}
            className="choices"
          >
            <Label className="question">{t('home.course')}</Label>
            {list.map((c) => (
              <Radio key={c.id} value={c.id}>
                {c.name}
              </Radio>
            ))}
          </RadioGroup>

          {openTest && (
            <div className="placement-open">
              <p>{t('home.placementOpen', { block: openTest.blockNumber })}</p>
              <div className="actions">
                <Button
                  className="react-aria-Button primary"
                  onPress={() => void navigate(`/placement/${openTest.testId}`)}
                >
                  {t('home.resumePlacement')}
                </Button>
                <Button
                  onPress={() => startPlacement.mutate({ restart: true })}
                  isDisabled={startPlacement.isPending}
                >
                  {t('home.restartPlacement')}
                </Button>
              </div>
            </div>
          )}

          {!entry?.currentLevel && overview.isLoading ? (
            <p>{t('app.loading')}</p>
          ) : isNew && !ownLevel && course ? (
            <>
              <p>{t('home.newCourseIntro', { course: course.name })}</p>
              {(start.error ?? startPlacement.error) && (
                <p role="alert">{(start.error ?? startPlacement.error)!.message}</p>
              )}
              <div className="actions">
                {!openTest && (
                  <Button
                    className="react-aria-Button primary"
                    onPress={() => startPlacement.mutate({ restart: false })}
                    isDisabled={startPlacement.isPending}
                  >
                    {t('home.takePlacement')}
                  </Button>
                )}
                {hasChapters && firstChapter ? (
                  <Button
                    onPress={() => startChapterOne.mutate()}
                    isDisabled={startChapterOne.isPending}
                  >
                    {t('home.startChapterOne')}
                  </Button>
                ) : (
                  course.levels.includes('A1') && (
                    <Button onPress={() => start.mutate('A1')} isDisabled={start.isPending}>
                      {t('home.startAtA1')}
                    </Button>
                  )
                )}
                <Button onPress={() => setOwnLevel(true)}>{t('home.chooseOwnLevel')}</Button>
                {hasChapters && <Link to={`/courses/${courseId}`}>{t('overview.link')}</Link>}
              </div>
            </>
          ) : (
            <>
              {hasChapters && (
                <div className="actions">
                  {nextChapter && (
                    <Link className="button-link primary" to={`/chapters/${nextChapter.id}`}>
                      {t('overview.continue', {
                        number: nextChapter.number,
                        title: nextChapter.title,
                      })}
                    </Link>
                  )}
                  <Link to={`/courses/${courseId}`}>{t('overview.link')}</Link>
                </div>
              )}
              {course && (
                <RadioGroup
                  value={chosen ?? null}
                  onChange={(v) => setChosenLevel(v as Level)}
                  className="choices levels"
                  aria-describedby="level-help"
                >
                  <Label className="question">{t('home.level')}</Label>
                  {course.levels.map((l) => (
                    <Radio key={l} value={l}>
                      {t(`home.levelNames.${l}`)}
                    </Radio>
                  ))}
                </RadioGroup>
              )}
              <p id="level-help" className="hint">
                {entry?.currentLevel
                  ? t('home.currentLevel', { level: entry.currentLevel })
                  : isNew && t('home.newCourse')}
              </p>

              {(start.error ?? startPlacement.error) && (
                <p role="alert">{(start.error ?? startPlacement.error)!.message}</p>
              )}
              <div className="actions">
                <Button
                  type="submit"
                  className={hasChapters ? 'react-aria-Button' : 'react-aria-Button primary'}
                  isDisabled={!chosen || start.isPending}
                >
                  {start.isPending
                    ? t('home.starting')
                    : hasChapters
                      ? t('home.mixed')
                      : t('home.start')}
                </Button>
                {!openTest && !isNew && (
                  <Button
                    onPress={() => startPlacement.mutate({ restart: false })}
                    isDisabled={startPlacement.isPending}
                  >
                    {t('home.retakePlacement')}
                  </Button>
                )}
              </div>
            </>
          )}
        </form>
      )}
    </>
  );
}
