/**
 * T051 — 002 US4 end to end: the placement test recommends a starting chapter, earlier chapters
 * are skipped and can still be studied (acceptance scenarios 1–3, quickstart W7). Until A1 is
 * complete the course is a copy of the real one with chapter 1 repeated as chapters 2–4.
 */
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, expect, launchApp } from './fixtures/app.js';
import { ITEMS, answer, skipSetup, takePlacement, type Item } from './helpers.js';

function contentWithChapters() {
  const content = mkdtempSync(join(tmpdir(), 'langapp-content-'));
  const course = join(content, 'nl-es');
  cpSync('content/nl-es', course, { recursive: true });
  const original = readFileSync('content/nl-es/A1/01-kennismaken.json', 'utf8');
  for (let n = 1; n <= 4; n++) {
    const slug = n === 1 ? 'kennismaken' : `kopie-${n}`;
    const chapter = JSON.parse(original.replaceAll('kennismaken', slug)) as {
      number: number;
      title: string;
      exercises: (Item & { placement?: boolean })[];
    };
    chapter.number = n;
    if (n > 1) chapter.title = `Kopie ${n}`;
    for (const e of chapter.exercises) {
      // A failed synthetic recording can count as skipped, which says nothing about a chapter.
      if (e.skill === 'speaking') e.placement = false;
      ITEMS.set(e.id, e);
    }
    writeFileSync(join(course, 'A1', `0${n}-${slug}.json`), JSON.stringify(chapter));
    if (n > 1)
      cpSync(join(course, 'audio/A1/kennismaken'), join(course, 'audio/A1', slug), {
        recursive: true,
      });
  }
  return content;
}

test('002 US4/W7: placement recommends a chapter; earlier ones are skipped but still open', async ({
  dataDir,
}) => {
  test.setTimeout(180_000);
  const content = contentWithChapters();
  const app = await launchApp(dataDir, { LANGAPP_CONTENT_DIR: content });
  try {
    const page = await app.firstWindow();
    await skipSetup(page);
    await page.getByRole('button', { name: 'Niveautest doen (± 25 minuten)' }).click();
    // Knows chapters 1 and 2, nothing after.
    await takePlacement(page, (id) => /^nl-es\.A1\.(kennismaken|kopie-2)\./.test(id));

    // Scenario 1: level and starting chapter, accept or choose another.
    await expect(page.getByText('Aanbevolen niveau: A1 – Beginner')).toBeVisible();
    await expect(page.getByText('Begin bij: A1 · Hoofdstuk 3: Kopie 3')).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Kies een ander niveau of hoofdstuk' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Begin bij hoofdstuk 3' }).click();
    await expect(page.getByRole('link', { name: 'Verder met hoofdstuk 3: Kopie 3' })).toBeVisible();

    // Scenario 2: earlier chapters are skipped, not finished.
    await page.getByRole('link', { name: 'Cursusoverzicht' }).click();
    const chapters = page.getByRole('region', { name: 'A1 – Beginner' }).getByRole('listitem');
    await expect(chapters).toHaveCount(4);
    for (const i of [0, 1])
      await expect(chapters.nth(i)).toContainText('Overgeslagen via de niveautest');
    await expect(chapters.nth(2)).toContainText('Volgende stap');
    await expect(page.getByText('0 van 4 hoofdstukken afgerond')).toBeVisible();

    // Scenario 3: a skipped chapter can still be finished.
    await chapters.nth(1).getByRole('link').click();
    for (const tab of ['Woorden', 'Tekst', 'Oefenen'])
      await page.getByRole('tab', { name: tab }).click();
    await page.getByRole('button', { name: 'Start oefenen' }).click();
    const progress = page.getByRole('progressbar', { name: 'Voortgang sessie' });
    await expect(progress).toBeVisible();
    const total = Number(/van (\d+)/.exec((await progress.getAttribute('aria-valuetext'))!)![1]);
    for (let i = 1; i <= total; i++) {
      await expect(progress).toHaveAttribute('aria-valuetext', `Oefening ${i} van ${total}`);
      await answer(page, true);
      await page
        .getByRole('button', { name: i === total ? 'Bekijk je resultaat' : 'Volgende oefening' })
        .click();
    }
    await expect(page.getByText('Hoofdstuk afgerond!')).toBeVisible();
  } finally {
    await app.close();
    rmSync(content, { recursive: true, force: true });
  }
});
