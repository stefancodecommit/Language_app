/**
 * T118 — a broken level file (quickstart V13): the error names file, exercise and field
 * (contracts/content-format.md rule 7), only that course is hidden, and the app stays usable.
 */
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, expect, launchApp } from './fixtures/app.js';
import { skipSetup } from './helpers.js';

test('a broken level file hides only that course, with a clear error', async ({ dataDir }) => {
  const content = mkdtempSync(join(tmpdir(), 'langapp-content-'));
  cpSync('content/nl-es', join(content, 'nl-es'), { recursive: true });
  cpSync('apps/server/tests/fixtures/content/nl-fr', join(content, 'nl-fr'), { recursive: true });
  // Remove the answers of the first B1 exercise.
  // A level that still uses a format-1 level file (A1 has chapters since 002).
  const file = join(content, 'nl-es', 'B1.json');
  const level = JSON.parse(readFileSync(file, 'utf8')) as { exercises: Record<string, unknown>[] };
  const brokenId = level.exercises[0]!.id as string;
  delete level.exercises[0]!.answers;
  writeFileSync(file, JSON.stringify(level, null, 2));

  const app = await launchApp(dataDir, { LANGAPP_CONTENT_DIR: content });
  try {
    const page = await app.firstWindow();
    await skipSetup(page);

    const status = await page.evaluate(async () => {
      const w = window as unknown as { langapp: { apiBase: string; token: string } };
      const res = await fetch(`${w.langapp.apiBase}/system/status`, {
        headers: { Authorization: `Bearer ${w.langapp.token}` },
      });
      return (await res.json()) as { contentErrors: string[] };
    });
    expect(status.contentErrors).toHaveLength(1);
    expect(status.contentErrors[0]).toMatch(
      new RegExp(`^nl-es/B1\\.json › ${brokenId.replace(/\./g, '\\.')} › answers: `),
    );

    // Only the valid course is offered, and it works.
    const courses = page.getByRole('radiogroup', { name: 'Cursus' }).getByRole('radio');
    await expect(courses).toHaveCount(1);
    await expect(page.getByRole('radio', { name: 'Spaans' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Begin bij A1' }).click();
    await expect(page.getByRole('progressbar', { name: 'Voortgang sessie' })).toBeVisible();
  } finally {
    await app.close();
    rmSync(content, { recursive: true, force: true });
  }
});
