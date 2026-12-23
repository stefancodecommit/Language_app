/**
 * On first start, opens the setup screen once if a required model is missing (R12). "Seen" is
 * stored in the learner profile: browser storage is tied to the server's random port.
 */
import { useEffect } from 'react';
import { useNavigate } from 'react-router';
import { z } from 'zod';
import { LearnerProfileView, ModelStatus } from '@langapp/shared';
import { useApi } from '../api/context.js';

export function FirstRun() {
  const api = useApi();
  const navigate = useNavigate();
  useEffect(() => {
    void (async () => {
      const profile = await api.get('/profile', LearnerProfileView);
      if (profile.setupSeen) return;
      const models = await api.get('/models', z.array(ModelStatus));
      if (models.some((m) => !m.fallback && m.state !== 'ready')) void navigate('/setup');
    })().catch(() => undefined);
  }, [api, navigate]);
  return null;
}
