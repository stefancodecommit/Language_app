/**
 * Course and level choice (T066; FR-001, US1 scenario 1). Shows the installed courses and only
 * the levels that have content; a new course starts at A1 unless the learner picks another level.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Button, Label, Radio, RadioGroup } from 'react-aria-components';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { CourseSummary, LearnerProfileView, SessionView, type Level } from '@langapp/shared';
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
  const level = chosenLevel && course?.levels.includes(chosenLevel) ? chosenLevel : fallbackLevel;

  const start = useMutation({
    mutationFn: async () => {
      if (!courseId || !level) return;
      if (entry?.currentLevel !== level) {
        await api.put(`/profile/courses/${courseId}/level`, LearnerProfileView, { level });
      }
      if (profile.data?.activeCourseId !== courseId) {
        await api.patch('/profile', LearnerProfileView, { activeCourseId: courseId });
      }
      const session = await api.post(`/courses/${courseId}/sessions`, SessionView, { level });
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
            start.mutate();
          }}
        >
          <RadioGroup
            value={courseId}
            onChange={(v) => {
              setChosenCourse(v);
              setChosenLevel(null);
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

          {course && (
            <RadioGroup
              value={level ?? null}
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
              : t('home.newCourse')}
          </p>

          {start.error && <p role="alert">{start.error.message}</p>}
          <div className="actions">
            <Button
              type="submit"
              className="react-aria-Button primary"
              isDisabled={!level || start.isPending}
            >
              {start.isPending ? t('home.starting') : t('home.start')}
            </Button>
          </div>
        </form>
      )}
    </>
  );
}
