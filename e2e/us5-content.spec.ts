/**
 * T061 — 002 US5 end to end with a temporary content folder: the validator and statistics as an
 * author runs them, broken and concept chapters hidden from learners, and the "Bronnen" screen
 * (acceptance scenarios 1–4, quickstart W8–W10).
 */
import { spawnSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { test, expect, launchApp } from './fixtures/app.js';
import { copyChapter, copyContent, editChapters } from './content.js';
import { skipSetup } from './helpers.js';

const tool = (name: string, content: string) => {
  const r = spawnSync('npx', ['tsx', `tools/content/${name}.ts`, content], { encoding: 'utf8' });
  return { code: r.status, text: r.stdout + r.stderr };
};
const tatoeba = { id: 't1', name: 'Tatoeba', url: 'https://tatoeba.org/nl/sentences/show/42' };

async function openOverview(page: Page) {
  await skipSetup(page);
  await page.getByRole('link', { name: 'Cursusoverzicht' }).click();
  return page.getByRole('region', { name: 'A1 – Beginner' });
}

test('002 US5/W8–W10: checked content, hidden broken chapter, sources', async ({ dataDir }) => {
  const content = copyContent();
  const concept = { status: 'concept', aiDrafted: true };
  editChapters(content, (c) => {
    c.review = concept;
    return c.number === 1;
  });
  copyChapter(content, 2, (c) => {
    c.review = concept;
    c.sources.push({ ...tatoeba, licence: 'CC-BY-2.0-FR' });
  });
  const broken = copyChapter(content, 3, (c) =>
    c.sources.push({ ...tatoeba, licence: 'CC-BY-NC-4.0' }),
  );
  rmSync(join(broken.audio, 'v002.ogg'));
  try {
    // Scenario 1 / W8: both problems, with file, chapter and item.
    const v = tool('validate', content);
    expect(v.code).toBe(1);
    expect(v.text).toContain(`${broken.file} › t1 › sources.0.licence: `);
    expect(v.text).toContain(
      `${broken.file} › nl-es.A1.${broken.slug}.v.002 › audio: file not found`,
    );
    expect(v.text).toContain('2 errors');

    // Scenario 2 / W9: the statistics count the valid chapters, all concept.
    const s = tool('stats', content);
    expect(s.code).toBe(1); // A1 is in release and not complete yet
    expect(s.text).toContain('A1: 2 chapters, target 10');
    expect(s.text).toContain('A1: 0 of 2 chapters reviewed');
    expect(s.text).toMatch(/2 Kopie 2\s+concept/);

    const app = await launchApp(dataDir, { LANGAPP_CONTENT_DIR: content });
    try {
      const page = await app.firstWindow();
      const chapters = (await openOverview(page)).getByRole('listitem');
      await expect(chapters).toHaveCount(2); // the broken chapter is not shown
      await expect(chapters.nth(1)).toContainText('Concept');

      // Scenario 4 / W10.
      await page.getByRole('link', { name: 'Bronnen' }).click();
      const source = page
        .getByRole('region', { name: 'Lesmateriaal Spaans' })
        .getByRole('listitem');
      await expect(source).toHaveCount(1);
      await expect(source).toContainText('Tatoeba');
      await expect(source).toContainText('CC BY 2.0 FR');
      await expect(source).toContainText('hoofdstuk 2: Kopie 2');
      for (const name of ['Software', 'Stemmen', 'AI-modellen'])
        await expect(
          page.getByRole('region', { name }).getByRole('listitem').first(),
        ).toBeVisible();
    } finally {
      await app.close();
    }
  } finally {
    rmSync(content, { recursive: true, force: true });
  }
});

test('002 US5 scenario 3: without the development switch only checked chapters are shown', async ({
  dataDir,
}) => {
  const content = copyContent();
  editChapters(content, (c) => {
    c.review =
      c.number === 1
        ? { status: 'reviewed', reviewer: 'Test', date: '2026-12-20' }
        : c.number === 2
          ? { status: 'ai-checked', aiDrafted: true, date: '2026-12-26' }
          : { status: 'concept' };
  });
  const app = await launchApp(dataDir, {
    LANGAPP_CONTENT_DIR: content,
    LANGAPP_INCLUDE_CONCEPT: '0',
  });
  try {
    const page = await app.firstWindow();
    const chapters = (await openOverview(page)).getByRole('listitem');
    await expect(chapters).toHaveCount(2);
    await expect(chapters.nth(0)).toContainText('Kennismaken');
    await expect(chapters.nth(0)).not.toContainText('AI-gecontroleerd');
    await expect(chapters.nth(1)).toContainText('AI-gecontroleerd');
    await expect(page.getByText('Concept', { exact: true })).toHaveCount(0);
  } finally {
    await app.close();
    rmSync(content, { recursive: true, force: true });
  }
});
