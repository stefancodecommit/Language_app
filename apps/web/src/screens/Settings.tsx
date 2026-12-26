/**
 * Settings (T113; FR-010, FR-024, R12): switch available features, keep recordings, export all
 * data via the desktop save dialog, and delete all data after typing an explicit confirmation.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Button, Input, Label, Switch, TextField } from 'react-aria-components';
import { Link, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import {
  CourseSummary,
  DELETE_CONFIRMATION,
  DataExport,
  LearnerProfileView,
  type ProfilePatch,
} from '@langapp/shared';
import { useApi } from '../api/context.js';
import { PageTitle } from '../components/PageTitle.js';

const FEATURES = ['explanations', 'speech'] as const;

function saveInBrowser(name: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

export function Settings() {
  const { t } = useTranslation();
  const api = useApi();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [message, setMessage] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const confirmRef = useRef<HTMLInputElement>(null);

  const profile = useQuery({
    queryKey: ['profile'],
    queryFn: () => api.get('/profile', LearnerProfileView),
  });
  const courses = useQuery({
    queryKey: ['courses'],
    queryFn: () => api.get('/courses', z.array(CourseSummary)),
  });
  const patch = useMutation({
    mutationFn: (body: ProfilePatch) => api.patch('/profile', LearnerProfileView, body),
    onSuccess: (p) => queryClient.setQueryData(['profile'], p),
  });
  const exportData = useMutation({
    mutationFn: async () => {
      const data = await api.get('/data/export', DataExport);
      const name = `taal-app-gegevens-${new Date().toISOString().slice(0, 10)}.json`;
      const content = JSON.stringify(data, null, 2);
      if (api.bridge.saveFile) return api.bridge.saveFile(name, content);
      saveInBrowser(name, content);
      return true;
    },
    onSuccess: (saved) => setMessage(saved ? t('settings.exported') : t('settings.notExported')),
  });
  const deleteAll = useMutation({
    mutationFn: () => api.delete('/data', { confirm: DELETE_CONFIRMATION }),
    onSuccess: async () => {
      await queryClient.invalidateQueries();
      void navigate('/');
    },
  });

  useEffect(() => {
    if (deleting) confirmRef.current?.focus();
  }, [deleting]);

  const p = profile.data;
  const sourcesOf = p?.activeCourseId ?? courses.data?.[0]?.id;
  return (
    <>
      <PageTitle>{t('settings.title')}</PageTitle>
      {profile.isLoading && <p>{t('app.loading')}</p>}
      {(profile.error ?? patch.error) && (
        <p role="alert">{(profile.error ?? patch.error)!.message}</p>
      )}

      {p && (
        <>
          <section aria-labelledby="features-title">
            <h2 id="features-title">{t('settings.features')}</h2>
            {FEATURES.map((name) => {
              const state = p.features[name];
              return (
                <div key={name} className="setting">
                  <Switch
                    isSelected={state === 'on'}
                    isDisabled={state === 'unavailable' || patch.isPending}
                    onChange={(on) => patch.mutate({ features: { [name]: on ? 'on' : 'off' } })}
                    {...(state === 'unavailable' ? { 'aria-describedby': `help-${name}` } : {})}
                  >
                    <span className="indicator" aria-hidden="true" />
                    {t(`settings.${name}`)}
                  </Switch>
                  {state === 'unavailable' && (
                    <p className="hint" id={`help-${name}`}>
                      {t(`settings.unavailable.${name}`)}{' '}
                      <Link to="/setup">{t('settings.toSetup')}</Link>
                    </p>
                  )}
                </div>
              );
            })}
          </section>

          <section aria-labelledby="recordings-title">
            <h2 id="recordings-title">{t('settings.recordings')}</h2>
            <div className="setting">
              <Switch
                isSelected={p.keepRecordings}
                isDisabled={patch.isPending}
                onChange={(on) => patch.mutate({ keepRecordings: on })}
                aria-describedby="help-recordings"
              >
                <span className="indicator" aria-hidden="true" />
                {t('settings.keepRecordings')}
              </Switch>
              <p className="hint" id="help-recordings">
                {t('settings.keepRecordingsHelp')}
              </p>
            </div>
          </section>

          <section aria-labelledby="data-title">
            <h2 id="data-title">{t('settings.data')}</h2>
            <p className="hint">{t('settings.dataHelp')}</p>
            <div className="actions">
              <Button onPress={() => exportData.mutate()} isDisabled={exportData.isPending}>
                {t('settings.export')}
              </Button>
              {!deleting && (
                <Button className="react-aria-Button danger" onPress={() => setDeleting(true)}>
                  {t('settings.delete')}
                </Button>
              )}
            </div>
            <p role="status" className="live">
              {message}
            </p>
            {exportData.error && <p role="alert">{exportData.error.message}</p>}

            {deleting && (
              <form
                className="danger-zone"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (confirmText === DELETE_CONFIRMATION) deleteAll.mutate();
                }}
              >
                <p id="delete-warning">{t('settings.deleteWarning')}</p>
                <TextField value={confirmText} onChange={setConfirmText}>
                  <Label>{t('settings.confirmLabel')}</Label>
                  <Input ref={confirmRef} autoComplete="off" aria-describedby="delete-warning" />
                </TextField>
                {deleteAll.error && <p role="alert">{deleteAll.error.message}</p>}
                <div className="actions">
                  <Button
                    type="submit"
                    className="react-aria-Button danger"
                    isDisabled={confirmText !== DELETE_CONFIRMATION || deleteAll.isPending}
                  >
                    {t('settings.confirm')}
                  </Button>
                  <Button
                    onPress={() => {
                      setDeleting(false);
                      setConfirmText('');
                    }}
                  >
                    {t('settings.cancel')}
                  </Button>
                </div>
              </form>
            )}
          </section>

          {sourcesOf && (
            <section aria-labelledby="about-title">
              <h2 id="about-title">{t('settings.about')}</h2>
              <p>
                <Link to={`/courses/${sourcesOf}/sources`}>{t('settings.sources')}</Link>
              </p>
            </section>
          )}
        </>
      )}
    </>
  );
}
