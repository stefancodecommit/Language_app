/**
 * First-run setup (T046, R12 "First run without waiting", FR-028). Explains the one-time model
 * download, starts it only after explicit consent, and can be skipped at any moment: the
 * download keeps running on the local server while the learner practises.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Label, ProgressBar } from 'react-aria-components';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { LearnerProfileView, ModelStatus } from '@langapp/shared';
import { z } from 'zod';
import { useApi } from '../api/context.js';
import { PageTitle } from '../components/PageTitle.js';
import { formatBytes, percent } from '../lib/format.js';

const ModelList = z.array(ModelStatus);
export function Setup() {
  const { t } = useTranslation();
  const api = useApi();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const models = useQuery({
    queryKey: ['models'],
    queryFn: () => api.get('/models', ModelList),
    refetchInterval: (q) => (q.state.data?.some((m) => m.state === 'downloading') ? 1000 : false),
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['models'] });

  const download = useMutation({
    mutationFn: async (ids: string[]) => {
      for (const id of ids) await api.post(`/models/${id}/download`, null);
    },
    onSettled: refresh,
  });
  const importFile = useMutation({
    mutationFn: async (id: string) => {
      const path = await api.bridge.pickModelFile?.();
      if (path) await api.post(`/models/${id}/import`, ModelStatus, { path });
    },
    onSettled: refresh,
  });

  const list = models.data ?? [];
  const needed = list.filter(
    (m) => !m.fallback && (m.state === 'missing' || m.state === 'invalid'),
  );
  const total = needed.reduce((sum, m) => sum + m.sizeBytes, 0);
  const downloading = list.filter((m) => m.state === 'downloading');

  const leave = () => {
    // Shown once (R12); if saving fails it simply shows again next start.
    void api
      .patch('/profile', LearnerProfileView, { setupSeen: true })
      .then((p) => queryClient.setQueryData(['profile'], p))
      .catch(() => undefined);
    void navigate('/');
  };

  return (
    <>
      <PageTitle>{t('setup.title')}</PageTitle>
      <p>{t('setup.intro')}</p>
      <p className="note">{t('setup.privacy')}</p>

      {models.isLoading && <p>{t('app.loading')}</p>}

      <ul className="model-list">
        {list.map((m) => {
          const purpose = t(`setup.purpose.${m.purpose}`);
          const name = m.fallback ? t('setup.fallbackName', { name: purpose }) : purpose;
          return (
            <li key={m.id} className="model">
              <h2 className="model-name">{name}</h2>
              {m.fallback && <p className="hint">{t('setup.fallback')}</p>}
              <p>
                {formatBytes(m.sizeBytes)}
                {m.source && <> · {t('setup.source', { host: m.source })}</>}
              </p>
              {m.state === 'downloading' ? (
                <ProgressBar value={percent(m.progress ?? 0)} className="progress">
                  {({ percentage }) => (
                    <>
                      <Label>{t('setup.progressLabel', { name })}</Label>
                      <div className="bar" aria-hidden="true">
                        <div className="fill" style={{ width: `${percentage}%` }} />
                      </div>
                    </>
                  )}
                </ProgressBar>
              ) : (
                <p className={`state state-${m.state}`}>
                  {t(`setup.state.${m.state}`)}
                  {m.error && <> — {m.error}</>}
                </p>
              )}
              {(m.state === 'missing' || m.state === 'invalid') && (
                <div className="actions">
                  {m.fallback && (
                    <Button onPress={() => download.mutate([m.id])}>
                      {t('setup.downloadOne')}
                    </Button>
                  )}
                  {api.bridge.pickModelFile && (
                    <Button
                      onPress={() => importFile.mutate(m.id)}
                      aria-describedby={`help-${m.id}`}
                    >
                      {t('setup.chooseFile')}
                    </Button>
                  )}
                  <span id={`help-${m.id}`} className="visually-hidden">
                    {t('setup.chooseFileHelp')}
                  </span>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      <div role="status" className="live">
        {downloading
          .map(
            (m) =>
              `${t(`setup.purpose.${m.purpose}`)}: ${t('setup.state.downloading', { percent: percent(m.progress ?? 0) })}`,
          )
          .join('. ')}
      </div>

      <div className="actions">
        {needed.length > 0 && (
          <>
            <p>{t('setup.totalSize', { size: formatBytes(total) })}</p>
            <Button className="primary" onPress={() => download.mutate(needed.map((m) => m.id))}>
              {t('setup.consent')}
            </Button>
          </>
        )}
        <Button onPress={leave}>
          {downloading.length || needed.length === 0 ? t('setup.continue') : t('setup.skip')}
        </Button>
      </div>
    </>
  );
}
