/** Shared end-to-end helpers: the real Spanish content, and answering an item right or wrong. */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { LEVELS } from '@langapp/shared';
import { expect } from './fixtures/app.js';

export type Item = {
  id: string;
  skill: string;
  type: string;
  answers: string[];
  acceptAlso?: string[];
  choices?: string[];
};

/** Every exercise and chapter word in the content: format-1 level files and format-2 chapters. */
export const ITEMS = new Map<string, Item>(
  LEVELS.flatMap((level) => {
    const files: string[] = [];
    if (existsSync(`content/nl-es/${level}.json`)) files.push(`content/nl-es/${level}.json`);
    if (existsSync(`content/nl-es/${level}`)) {
      for (const f of readdirSync(`content/nl-es/${level}`).filter((n) => n.endsWith('.json'))) {
        files.push(`content/nl-es/${level}/${f}`);
      }
    }
    return files.flatMap((file) => {
      const content = JSON.parse(readFileSync(file, 'utf8')) as {
        exercises: Item[];
        lesson?: { vocabulary: { id: string; term: string }[] };
      };
      // Chapter words come back as recall exercises (002 US3).
      const words = (content.lesson?.vocabulary ?? []).map((v): Item => ({
        id: v.id,
        skill: 'writing',
        type: 'recall',
        answers: [v.term],
      }));
      return [...content.exercises, ...words].map((e) => [e.id, e] as const);
    });
  }),
);

export async function skipSetup(page: Page) {
  await page.getByRole('button', { name: 'Nu overslaan' }).click({ timeout: 60_000 });
  await expect(page.getByRole('heading', { level: 1, name: 'Oefenen' })).toBeVisible();
}

/** The content item currently on screen. */
export async function currentItem(page: Page): Promise<Item> {
  const id = (await page.locator('.exercise-card').getAttribute('data-exercise-id'))!;
  return ITEMS.get(id)!;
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

/** Answers the item on screen: right, wrong, or with the given text. */
export async function answer(page: Page, how: boolean | { text: string }) {
  const item = await currentItem(page);
  const ok = how !== false;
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
  const text = typeof how === 'object' ? how.text : how ? item.answers[0]! : 'no lo sé';
  await page.getByRole('textbox').fill(text);
  await page.getByRole('textbox').press('Enter');
}

/**
 * Starts a mixed practice session at `level` from the home screen. Since 002 a new learner of a
 * course with chapters is offered "Begin bij hoofdstuk 1"; mixed practice is "Zelf een niveau
 * kiezen" → level → "Gemengd oefenen". Waits until the course's chapters are loaded, because the
 * buttons depend on them.
 */
export async function startMixed(page: Page, level: 'A1' | 'A2' = 'A1') {
  await expect(page.getByRole('link', { name: 'Cursusoverzicht' })).toBeVisible();
  const own = page.getByRole('button', { name: 'Zelf een niveau kiezen' });
  if (await own.isVisible()) await own.click();
  const names = { A1: 'A1 – Beginner', A2: 'A2 – Basis' };
  await page.locator('label.react-aria-Radio').filter({ hasText: names[level] }).click();
  await page.getByRole('button', { name: 'Gemengd oefenen' }).click();
}

/** Mixed practice at A1 (the 001 tests). */
export const startMixedA1 = (page: Page) => startMixed(page, 'A1');
