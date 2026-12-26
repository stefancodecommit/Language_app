/**
 * T077 — US2 end to end: placement with the real Spanish content (fake speech, synthetic
 * microphone). Covers acceptance scenarios 1–4 and quickstart V5–V6.
 */
import type { Page } from '@playwright/test';
import { levelIndex, type Level } from '@langapp/shared';
import { test, expect, launchApp } from './fixtures/app.js';
import { answer, skipSetup, takePlacement as takeTest } from './helpers.js';

const takePlacement = (page: Page, knows: Level | null) =>
  takeTest(
    page,
    (id) => knows !== null && levelIndex(id.split('.')[1] as Level) <= levelIndex(knows),
  );

test('US2/V5: placement right up to B1 recommends B1; accepting opens the course at B1', async ({
  page,
}) => {
  await skipSetup(page);
  // Scenario 1: a course not yet started offers the test or a start at A1.
  await expect(page.getByRole('button', { name: 'Begin bij hoofdstuk 1' })).toBeVisible();
  await expect(page.getByText(/geen tijdslimiet/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Niveautest doen (± 25 minuten)' }).click();
  await expect(page.getByText(/geen tijdslimiet/)).toBeVisible();
  await expect(page.getByText(/^Verstreken tijd: /)).toBeVisible();

  await takePlacement(page, 'B1');

  // Scenario 2: one level, per skill, accept or choose another.
  await expect(page.getByText('Aanbevolen niveau: B1 – Gemiddeld')).toBeVisible();
  await expect(page.getByRole('meter')).not.toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Kies een ander niveau' })).toBeVisible();
  await page.getByRole('button', { name: 'Begin op B1' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Oefenen' })).toBeVisible();
  await expect(page.getByText('Je huidige niveau: B1')).toBeVisible();
  await expect(page.getByRole('radio', { name: 'B1 – Gemiddeld' })).toBeChecked();

  // Scenario 4: a retake stores a new result and keeps the old one visible.
  await page.getByRole('button', { name: 'Niveautest opnieuw doen' }).click();
  await takePlacement(page, null);
  await expect(page.getByText('Aanbevolen niveau: A1 – Beginner')).toBeVisible();
  const history = page.getByRole('region', { name: 'Eerdere uitslagen' });
  await expect(history).toContainText('aanbevolen B1');
});

test('US2/V6: closing the app mid-test resumes at the same item; it can also be restarted', async ({
  dataDir,
}) => {
  let app = await launchApp(dataDir);
  let page = await app.firstWindow();
  await skipSetup(page);
  await page.getByRole('button', { name: 'Niveautest doen (± 25 minuten)' }).click();
  for (let i = 0; i < 2; i++) {
    await answer(page, true);
    await page.getByRole('button', { name: 'Volgende vraag' }).click();
  }
  // Pause is available at any moment (WCAG 2.2.1).
  await page.getByRole('button', { name: 'Pauzeren' }).click();
  await expect(page.getByText(/gepauzeerd/)).toBeVisible();
  await page.getByRole('button', { name: 'Verder gaan' }).click();
  await expect(page.locator('.placement-status p').first()).toHaveText(/vraag 3 van 6/);
  const itemBefore = await page.locator('.exercise-card').getAttribute('data-exercise-id');
  await app.close();

  // Scenario 3 / V6: reopen and resume.
  app = await launchApp(dataDir);
  page = await app.firstWindow();
  await expect(page.getByText(/Je niveautest is nog niet af \(blok 1\)/)).toBeVisible({
    timeout: 60_000,
  });
  await page.getByRole('button', { name: 'Verder met de niveautest' }).click();
  await expect(page.getByText('Je gaat verder waar je gebleven was.')).toBeVisible();
  await expect(page.locator('.placement-status p').first()).toHaveText(/vraag 3 van 6/);
  expect(await page.locator('.exercise-card').getAttribute('data-exercise-id')).toBe(itemBefore);

  // Or restart from scratch.
  await page
    .getByRole('navigation', { name: 'Hoofdmenu' })
    .getByRole('link', { name: 'Oefenen' })
    .click();
  await page.getByRole('button', { name: 'Niveautest opnieuw beginnen' }).click();
  await expect(page.locator('.placement-status p').first()).toHaveText(/^Blok 1 .* vraag 1 van 6/);
  await app.close();
});
