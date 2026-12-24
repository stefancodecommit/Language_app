import i18n from '../i18n/index.js';

/** Dutch name of a grammar tag from the content, e.g. `ser-estar` → "ser / estar". */
export function tagLabel(tag: string): string {
  const key = `tags.${tag}`;
  return i18n.exists(key) ? i18n.t(key) : tag.replace(/-/g, ' ');
}
