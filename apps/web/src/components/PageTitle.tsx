import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';

/**
 * The page's single h1. It can receive focus (tabIndex -1) so the layout can move focus to it on
 * navigation, and it sets the window title.
 */
export function PageTitle({ children }: { children: string }) {
  const { t } = useTranslation();
  useEffect(() => {
    document.title = `${children} – ${t('app.name')}`;
  }, [children, t]);
  return (
    <h1 tabIndex={-1} className="page-title">
      {children}
    </h1>
  );
}
