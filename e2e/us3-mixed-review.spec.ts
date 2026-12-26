/**
 * T040 — 002 US3 end to end: mixed practice from opened chapters, and chapter words coming back as
 * recall exercises on a later day (acceptance scenarios 1–3, quickstart W6). The split over the two
 * most recent chapters needs more chapters than exist yet and is covered by the unit tests.
 */
import type { ElectronApplication, Page } from '@playwright/test';
import { test, expect, launchApp } from './fixtures/app.js';
import { answer, currentItem, skipSetup, startMixed } from './helpers.js';

const DAY = 86_400_000;
const WORD_MARK = 'Herhaling: een woord dat je hebt geleerd';

/** Answers a whole session right; returns the exercise ids and how many were marked as words. */
async function practise(page: Page) {
  const progress = page.getByRole('progressbar', { name: 'Voortgang sessie' });
  await expect(progress).toBeVisible();
  const total = Number(/van (\d+)/.exec((await progress.getAttribute('aria-valuetext'))!)![1]);
  const ids: string[] = [];
  let marked = 0;
  for (let i = 1; i <= total; i++) {
    await expect(progress).toHaveAttribute('aria-valuetext', `Oefening ${i} van ${total}`);
    const item = await currentItem(page);
    ids.push(item.id);
    if (item.type === 'recall') {
      await expect(page.getByText(WORD_MARK)).toBeVisible();
      marked++;
    }
    await answer(page, true);
    await expect(page.getByText('Goed!')).toBeVisible();
    await page
      .getByRole('button', { name: i === total ? 'Bekijk je resultaat' : 'Volgende oefening' })
      .click();
  }
  await expect(page.getByText('Totaalscore: 100%')).toBeVisible();
  return { ids, marked };
}

test('002 US3/W6: mixed practice from opened chapters, words return when due', async ({
  dataDir,
}) => {
  test.setTimeout(240_000);
  let app: ElectronApplication | undefined;
  const open = async (days: number) => {
    await app?.close();
    app = await launchApp(dataDir, { LANGAPP_CLOCK_OFFSET_MS: String(days * DAY) });
    return app.firstWindow();
  };
  try {
    let page = await open(0);
    await skipSetup(page);
    // Study chapter 1, then practise the same day: only its exercises, no words yet.
    await page.getByRole('button', { name: 'Begin bij hoofdstuk 1' }).click();
    const opened = page.waitForResponse((r) => r.url().endsWith('/parts/vocabulary/opened'));
    await page.getByRole('tab', { name: 'Woorden' }).click();
    expect((await opened).status()).toBe(200);
    const home = () =>
      page
        .getByRole('navigation', { name: 'Hoofdmenu' })
        .getByRole('link', { name: 'Oefenen' })
        .click();
    await home();
    await startMixed(page);
    const today = await practise(page);
    expect(today.ids.every((id) => id.startsWith('nl-es.A1.kennismaken.'))).toBe(true);
    expect(today.marked).toBe(0);

    // Two days later the words are due.
    page = await open(2);
    await expect(page.getByRole('heading', { level: 1, name: 'Oefenen' })).toBeVisible({
      timeout: 60_000,
    });
    await startMixed(page);
    const later = await practise(page);
    expect(later.ids.every((id) => id.startsWith('nl-es.A1.kennismaken.'))).toBe(true);
    expect(later.marked).toBeGreaterThanOrEqual(1);
    expect(later.marked).toBeLessThanOrEqual(Math.floor(later.ids.length * 0.3));

    await page
      .getByRole('navigation', { name: 'Hoofdmenu' })
      .getByRole('link', { name: 'Voortgang' })
      .click();
    await expect(page.getByText('Woorden bij de eerste herhaling goed: 100%')).toBeVisible();
  } finally {
    await app?.close();
  }
});
