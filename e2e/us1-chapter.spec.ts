/**
 * T018 — 002 US1 end to end on the development chapter A1 · 1 "Kennismaken": lesson parts, audio,
 * translation, a chapter round, finishing (acceptance scenarios 1–5, quickstart W1–W3).
 */
import type { Page } from '@playwright/test';
import { test, expect } from './fixtures/app.js';
import { answer, skipSetup } from './helpers.js';

const CHAPTER = 'nl-es.A1.kennismaken';

async function openChapter(page: Page) {
  const origin = new URL(page.url()).origin;
  await page.goto(`${origin}/chapters/${CHAPTER}`);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Hoofdstuk 1: Kennismaken' }),
  ).toBeVisible();
}

async function playRound(page: Page) {
  const progress = page.getByRole('progressbar', { name: 'Voortgang sessie' });
  await expect(progress).toBeVisible();
  const total = Number(/van (\d+)/.exec((await progress.getAttribute('aria-valuetext'))!)![1]);
  for (let i = 1; i <= total; i++) {
    await expect(progress).toHaveAttribute('aria-valuetext', `Oefening ${i} van ${total}`);
    expect(await page.locator('.exercise-card').getAttribute('data-exercise-id')).toMatch(
      new RegExp(`^${CHAPTER.replace(/\./g, '\\.')}\\.`),
    );
    await answer(page, true);
    await page
      .getByRole('button', { name: i === total ? 'Bekijk je resultaat' : 'Volgende oefening' })
      .click();
  }
  return total;
}

test('002 US1/W1–W2: learn a chapter and finish it', async ({ page }) => {
  await skipSetup(page);
  await openChapter(page);

  // Scenario 1: topic, goal and the four parts.
  await expect(page.getByText(/Je kunt groeten, jezelf voorstellen/)).toBeVisible();
  const tabs = page.getByRole('tablist', { name: 'Onderdelen van het hoofdstuk' }).getByRole('tab');
  await expect(tabs).toHaveText(['Uitleg', 'Woorden', 'Tekst', 'Oefenen']);
  await expect(page.locator('[lang="es"]').first()).toBeVisible();

  // Scenario 2: words with meaning, example and audio.
  await page.getByRole('tab', { name: 'Woorden' }).click();
  await expect(page.getByText('el nombre', { exact: true })).toHaveAttribute('lang', 'es');
  await expect(page.getByText('de naam', { exact: true })).toBeVisible();
  for (const term of ['hola', 'el nombre', 'vivir']) {
    await page.getByRole('button', { name: `Uitspraak van ${term} afspelen` }).click();
  }
  await expect(page.getByText('De audio kan niet worden afgespeeld.')).toHaveCount(0);

  // Scenario 3: the dialogue, audio and translation.
  await page.getByRole('tab', { name: 'Tekst' }).click();
  await page.getByRole('button', { name: 'Tekst afspelen' }).click();
  await expect(page.getByText('Hallo, goedemorgen. Ik heet Lucía. Hoe heet jij?')).toHaveCount(0);
  // React Aria hides the native switch behind its label, which is what a user clicks.
  await page.locator('label').filter({ hasText: 'Vertaling tonen' }).click();
  await expect(page.getByRole('switch', { name: 'Vertaling tonen' })).toBeChecked();
  await expect(page.getByText('Hallo, goedemorgen. Ik heet Lucía. Hoe heet jij?')).toBeVisible();

  // Scenarios 4–5: a round of this chapter's exercises, then finished.
  await page.getByRole('tab', { name: 'Oefenen' }).click();
  await page.getByRole('button', { name: 'Start oefenen' }).click();
  const total = await playRound(page);
  expect(total).toBeGreaterThanOrEqual(16);
  await expect(page.getByText('Hoofdstuk afgerond!')).toBeVisible();
  await page.getByRole('link', { name: 'Terug naar het hoofdstuk' }).click();
  await expect(page.getByText(/Afgerond/).first()).toBeVisible();
});

test('002 US1/W3: a good round without opening the text does not finish the chapter', async ({
  page,
}) => {
  await skipSetup(page);
  await openChapter(page);
  await page.getByRole('tab', { name: 'Woorden' }).click();
  await page.getByRole('tab', { name: 'Oefenen' }).click();
  await expect(page.getByText(/Bekijk ook nog: Tekst/)).toBeVisible();
  await page.getByRole('button', { name: 'Start oefenen' }).click();
  await playRound(page);
  await expect(page.getByText('Nog niet afgerond')).toBeVisible();
  await expect(page.getByText(/Bekijk ook nog: Tekst/)).toBeVisible();
});
