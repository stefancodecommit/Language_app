/** Routes and the app root (T044). */
import { Route, Routes } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Layout } from './components/Layout.js';
import { Home } from './screens/Home.js';
import { NotFound } from './screens/NotFound.js';
import { Placeholder } from './screens/Placeholder.js';
import { Setup } from './screens/Setup.js';

export function AppRoutes() {
  const { t } = useTranslation();
  return (
    <Layout>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/setup" element={<Setup />} />
        <Route path="/progress" element={<Placeholder title={t('progress.title')} />} />
        <Route path="/settings" element={<Placeholder title={t('settings.title')} />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Layout>
  );
}
