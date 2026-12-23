/** Routes and the app root (T044). */
import { Route, Routes } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Layout } from './components/Layout.js';
import { CourseSelect } from './screens/CourseSelect.js';
import { NotFound } from './screens/NotFound.js';
import { Placeholder } from './screens/Placeholder.js';
import { Placement } from './screens/Placement.js';
import { PlacementResult } from './screens/PlacementResult.js';
import { Session } from './screens/Session.js';
import { Summary } from './screens/Summary.js';
import { Setup } from './screens/Setup.js';

export function AppRoutes() {
  const { t } = useTranslation();
  return (
    <Layout>
      <Routes>
        <Route path="/" element={<CourseSelect />} />
        <Route path="/session/:id" element={<Session />} />
        <Route path="/session/:id/summary" element={<Summary />} />
        <Route path="/placement/:id" element={<Placement />} />
        <Route path="/placement/:id/result" element={<PlacementResult />} />
        <Route path="/setup" element={<Setup />} />
        <Route path="/progress" element={<Placeholder title={t('progress.title')} />} />
        <Route path="/settings" element={<Placeholder title={t('settings.title')} />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Layout>
  );
}
