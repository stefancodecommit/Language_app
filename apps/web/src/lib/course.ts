/** Small helpers about courses and their content. */

/** `nl-es` → `es`: the target language, for `lang` attributes. */
export const targetLangOf = (courseId: string) => courseId.split('-')[1] ?? courseId;

/**
 * URL of a course audio file. The server serves them outside /api/v1 (no token needed), on the
 * same origin as the API.
 */
export function contentUrl(apiBase: string, courseId: string, path: string): string {
  return `${apiBase.replace(/\/api\/v1\/?$/, '')}/content/${courseId}/${path}`;
}
