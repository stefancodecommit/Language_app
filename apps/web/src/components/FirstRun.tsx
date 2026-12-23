/** On first start, opens the setup screen once if a required model is missing (R12). */
import { useEffect } from 'react';
import { useNavigate } from 'react-router';
import { z } from 'zod';
import { ModelStatus } from '@langapp/shared';
import { useApi } from '../api/context.js';
import { SETUP_SEEN_KEY } from '../screens/Setup.js';

export function FirstRun() {
  const api = useApi();
  const navigate = useNavigate();
  useEffect(() => {
    let seen = false;
    try {
      seen = localStorage.getItem(SETUP_SEEN_KEY) === '1';
    } catch {
      // ignore
    }
    if (seen) return;
    api
      .get('/models', z.array(ModelStatus))
      .then((models) => {
        if (models.some((m) => !m.fallback && m.state !== 'ready')) void navigate('/setup');
      })
      .catch(() => undefined);
  }, [api, navigate]);
  return null;
}
