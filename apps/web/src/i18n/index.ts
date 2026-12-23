/** UI strings (FR-027): all text lives in nl.json; nothing is hard-coded in components. */
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import nl from './nl.json';

void i18n.use(initReactI18next).init({
  lng: 'nl',
  fallbackLng: 'nl',
  resources: { nl: { translation: nl } },
  interpolation: { escapeValue: false }, // React escapes already
  returnNull: false,
});

export default i18n;
