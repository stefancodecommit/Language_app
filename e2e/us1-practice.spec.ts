/**
 * T058 — US1 end to end with the real Spanish content, fake speech recognition and a synthetic
 * microphone (LANGAPP_FAKE_SPEECH=1). Covers acceptance scenarios 1–4 and 6, quickstart V1–V4.
 */
import type { Page } from '@playwright/test';
import { startMixedA1 } from './helpers.js';
import { test, expect } from './fixtures/app.js';

const SKILL_NAMES = ['Lezen', 'Schrijven', 'Luisteren', 'Spreken'];

async function skipSetup(page: Page) {
  await page.getByRole('button', { name: 'Nu overslaan' }).click({ timeout: 60_000 });
  await expect(page.getByRole('heading', { level: 1, name: 'Oefenen' })).toBeVisible();
}

/** Answers every exercise; returns the skills seen and the slowest feedback time. */
async function practiseSession(page: Page) {
  const progress = page.getByRole('progressbar', { name: 'Voortgang sessie' });
  await expect(progress).toBeVisible();
  const total = Number(/van (\d+)/.exec((await progress.getAttribute('aria-valuetext')) ?? '')![1]);
  const skills = new Set<string>();
  let slowest = 0;
  let spoke = false;

  for (let i = 1; i <= total; i++) {
    await expect(progress).toHaveAttribute('aria-valuetext', `Oefening ${i} van ${total}`);
    const skill = (await page.locator('.exercise-skill').textContent())!.trim();
    skills.add(skill);

    let started = 0;
    const record = page.getByRole('button', { name: 'Opname starten' });
    if (await record.isVisible()) {
      await record.click();
      await page.waitForTimeout(1200);
      started = Date.now();
      await page.getByRole('button', { name: 'Opname stoppen' }).click();
      spoke = true;
    } else if (await page.locator('.exercise label.react-aria-Radio').first().isVisible()) {
      await page.locator('.exercise label.react-aria-Radio').first().click();
      started = Date.now();
      await page.getByRole('button', { name: 'Controleren' }).click();
    } else {
      await page.getByRole('textbox').fill('no sé');
      started = Date.now();
      await page.getByRole('textbox').press('Enter');
    }

    // Scenario 3: result, expected answer and points.
    const status = page.locator('.feedback-result');
    await expect(status).toBeVisible();
    slowest = Math.max(slowest, Date.now() - started);
    await expect(status).toHaveText(/Goed!|Bijna goed|Niet goed/);
    await expect(status).toHaveText(/\d+ punt/);
    await expect(page.getByText('Juiste antwoord:')).toBeVisible();
    if (skill === 'Spreken') {
      // Scenario 6: what the app recognised.
      await expect(page.getByText('De app verstond:')).toBeVisible();
      await expect(status).toHaveText(/Goed!/);
    }
    const next = page.getByRole('button', {
      name: i === total ? 'Bekijk je resultaat' : 'Volgende oefening',
    });
    await expect(next).toBeFocused();
    await next.press('Enter');
  }
  return { total, skills, slowest, spoke };
}

test('US1: choose Spanish and a level, practise a mixed session, see the score', async ({
  page,
}) => {
  await skipSetup(page);

  // Scenario 1: the installed course with all six levels.
  await expect(page.getByRole('radio', { name: 'Spaans' })).toBeChecked();
  await page.getByRole('button', { name: 'Zelf een niveau kiezen' }).click();
  const levels = page.getByRole('radiogroup', { name: 'Niveau' }).getByRole('radio');
  await expect(levels).toHaveCount(6);
  await expect(page.getByRole('radio', { name: 'A1 – Beginner' })).toBeChecked();

  await page.getByRole('button', { name: 'Gemengd oefenen' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Oefensessie' })).toBeVisible();

  // Scenario 2: 10–20 exercises from at least three skills.
  const first = await practiseSession(page);
  expect(first.total).toBeGreaterThanOrEqual(10);
  expect(first.total).toBeLessThanOrEqual(20);
  expect(first.skills.size).toBeGreaterThanOrEqual(3);
  expect(first.slowest).toBeLessThan(2000);

  // Scenario 4: overall score and per-skill score.
  await expect(page.getByRole('heading', { level: 1, name: 'Resultaat' })).toBeVisible();
  await expect(page.getByText(/^Totaalscore: \d+%$/)).toBeVisible();
  for (const name of SKILL_NAMES) {
    await expect(page.locator('.skill-scores li').filter({ hasText: name })).toHaveCount(1);
  }

  // A second session: together the two cover all four skills.
  await page.getByRole('button', { name: 'Nieuwe sessie' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Oefensessie' })).toBeVisible();
  const second = await practiseSession(page);
  expect(new Set([...first.skills, ...second.skills])).toEqual(new Set(SKILL_NAMES));
  expect(first.spoke || second.spoke).toBe(true);
  await expect(page.getByText(/^Totaalscore: \d+%$/)).toBeVisible();
});

test('US1: an unfinished session is resumed where the learner left off', async ({ page }) => {
  await skipSetup(page);
  await startMixedA1(page);
  const progress = page.getByRole('progressbar', { name: 'Voortgang sessie' });
  await expect(progress).toHaveAttribute('aria-valuetext', /^Oefening 1 van/);

  // Answer one exercise, then leave via the main menu.
  const radio = page.locator('.exercise label.react-aria-Radio').first();
  if (await page.getByRole('button', { name: 'Opname starten' }).isVisible()) {
    await page.getByRole('button', { name: 'Opname starten' }).click();
    await page.waitForTimeout(1000);
    await page.getByRole('button', { name: 'Opname stoppen' }).click();
  } else if (await radio.isVisible()) {
    await radio.click();
    await page.getByRole('button', { name: 'Controleren' }).click();
  } else {
    await page.getByRole('textbox').fill('hola');
    await page.getByRole('textbox').press('Enter');
  }
  await expect(page.locator('.feedback-result')).toBeVisible();
  await page
    .getByRole('navigation', { name: 'Hoofdmenu' })
    .getByRole('link', { name: 'Oefenen' })
    .click();

  await page.getByRole('button', { name: 'Gemengd oefenen' }).click();
  await expect(page.getByText('Je gaat verder waar je gebleven was.')).toBeVisible();
  await expect(progress).toHaveAttribute('aria-valuetext', /^Oefening 2 van/);
});
