/**
 * App layout (T044): skip link, header with labelled navigation, and main. Moves focus to the
 * page heading after navigation so screen-reader and keyboard users land on the new page.
 */
import { useEffect, useRef, type ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router';
import { useTranslation } from 'react-i18next';

export function Layout({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const location = useLocation();
  const firstRender = useRef(true);

  useEffect(() => {
    document.documentElement.lang = 'nl';
    document.documentElement.dir = 'ltr';
  }, []);

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    const heading = document.querySelector<HTMLElement>('main h1');
    (heading ?? document.getElementById('main'))?.focus();
  }, [location.pathname]);

  return (
    <>
      <a className="skip-link" href="#main">
        {t('app.skipToContent')}
      </a>
      <header className="app-header">
        <span className="app-name">{t('app.name')}</span>
        <nav aria-label={t('app.nav.label')}>
          <ul>
            <li>
              <NavLink to="/" end>
                {t('app.nav.practice')}
              </NavLink>
            </li>
            <li>
              <NavLink to="/progress">{t('app.nav.progress')}</NavLink>
            </li>
            <li>
              <NavLink to="/settings">{t('app.nav.settings')}</NavLink>
            </li>
          </ul>
        </nav>
      </header>
      <main id="main" tabIndex={-1}>
        {children}
      </main>
    </>
  );
}
