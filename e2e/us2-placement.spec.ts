/**
 * T077 — US2 end to end: placement with the real Spanish content (fake speech, synthetic
 * microphone). Covers acceptance scenarios 1–4 and quickstart V5–V6.
 */
import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { LEVELS, levelIndex, type Level } from '@langapp/shared';
import { test, expect, launchApp } from './fixtures/app.js';

type Item = { id: string; type: string; answers: string[]; choices?: string[] };
const ITEMS = new Map<string, Item>(
  LEVELS.flatMap((level) =>
    (
      JSON.parse(readFileSync(`content/nl-es/${level}.json`, 'utf8')) as { exercises: Item[] }
    ).exercises.map((e) => [e.id, e] as const),
  ),
);

async function skipSetup(page: Page) {
  await page.getByRole('button', { name: 'Nu overslaan' }).click({ timeout: 60_000 });
  await expect(page.getByRole('heading', { level: 1, name: 'Oefenen' })).toBeVisible();
}

async function speak(page: Page, ok: boolean) {
  for (let i = 0; i < 4; i++) {
    await page.getByRole('button', { name: 'Opname starten' }).click();
    await page.waitForTimeout(ok ? 1200 : 50);
    const response = page
      .waitForResponse((r) => r.url().includes('/answers/speech'), { timeout: 5000 })
      .catch(() => null);
    await page.getByRole('button', { name: 'Opname stoppen' }).click();
    const r = await response;
    if (!r) {
      // A recording too short to decode: the app offers to skip instead.
      await page.getByRole('button', { name: /overslaan/ }).click();
      return;
    }
    if (r.status() === 200) return;
    expect(r.status()).toBe(422);
  }
  throw new Error('speaking item was never scored');
}

/** Answers the item on screen right or wrong. */
async function answer(page: Page, ok: boolean) {
  const id = (await page.locator('.exercise-card').getAttribute('data-exercise-id'))!;
  const item = ITEMS.get(id)!;
  if (item.type === 'speak') return speak(page, ok);
  if (item.type === 'multiple-choice') {
    const choice = ok ? item.answers[0]! : item.choices!.find((c) => c !== item.answers[0])!;
    await page
      .locator('.exercise label.react-aria-Radio')
      .filter({ hasText: choice })
      .first()
      .click();
    await page.getByRole('button', { name: 'Controleren' }).click();
    return;
  }
  await page.getByRole('textbox').fill(ok ? item.answers[0]! : 'no lo sé');
  await page.getByRole('textbox').press('Enter');
}

/** Takes the whole test, right up to `knows` (null: everything wrong). */
async function takePlacement(page: Page, knows: Level | null) {
  await expect(page.getByRole('heading', { level: 1, name: 'Niveautest' })).toBeVisible();
  for (let guard = 0; guard < 60; guard++) {
    if (await page.getByRole('heading', { level: 1, name: 'Uitslag niveautest' }).isVisible())
      return;
    const position = (await page.locator('.placement-status p').first().textContent()) ?? '';
    expect(position).toMatch(/^Blok \d \(maximaal 8\)/);
    const card = page.locator('.exercise-card');
    await expect(card).toBeVisible();
    const level = (await card.getAttribute('data-exercise-id'))!.split('.')[1] as Level;
    await answer(page, knows !== null && levelIndex(level) <= levelIndex(knows));
    const status = page.locator('.feedback-result');
    await expect(status).toBeVisible();
    await expect(status).toHaveText(/^.\s*(Goed|Bijna goed|Niet goed|Overgeslagen)$/);
    await expect(page.getByText('Juiste antwoord:')).toHaveCount(0);
    const next = page.getByRole('button', { name: 'Volgende vraag' });
    await expect(next).toBeFocused();
    await next.press('Enter');
    await page.waitForURL(/\/placement\//);
  }
  throw new Error('placement did not finish');
}

test('US2/V5: placement right up to B1 recommends B1; accepting opens the course at B1', async ({
  page,
}) => {
  await skipSetup(page);
  // Scenario 1: a course not yet started offers the test or a start at A1.
  await expect(page.getByRole('button', { name: 'Begin bij A1' })).toBeVisible();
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
