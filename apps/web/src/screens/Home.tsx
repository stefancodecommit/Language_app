import { useTranslation } from 'react-i18next';
import { PageTitle } from '../components/PageTitle.js';

/** Practice home. Course and level choice arrive with User Story 1. */
export function Home() {
  const { t } = useTranslation();
  return <PageTitle>{t('home.title')}</PageTitle>;
}
