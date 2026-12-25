/**
 * T104 — US4 end to end: sessions on simulated later days (app restarts with a clock offset),
 * review items, level-up, progress after restart, export and delete. Scenarios 2–5, V9–V10;
 * scenario 1 (courses kept apart) needs a second course and is covered by the integration tests.
 */
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ElectronApplication, Page } from '@playwright/test';
import { test, expect, launchApp } from './fixtures/app.js';
import { answer, skipSetup, startMixed } from './helpers.js';

const DAY = 86_400_000;

/** Answers a whole session right or wrong; returns how many items were marked as review. */
async function practise(page: Page, right: boolean) {
  const progress = page.getByRole('progressbar', { name: 'Voortgang sessie' });
  await expect(progress).toBeVisible();
  const total = Number(/van (\d+)/.exec((await progress.getAttribute('aria-valuetext'))!)![1]);
  let reviews = 0;
  for (let i = 1; i <= total; i++) {
    await expect(progress).toHaveAttribute('aria-valuetext', `Oefening ${i} van ${total}`);
    if (await page.getByText('Herhaling: deze oefening ging eerder mis').isVisible()) reviews++;
    await answer(page, right);
    await page
      .getByRole('button', { name: i === total ? 'Bekijk je resultaat' : 'Volgende oefening' })
      .click();
  }
  await expect(page.getByText(/^Totaalscore: \d+%$/)).toBeVisible();
  return { total, reviews };
}

test('US4/V9–V10: review on later days, level-up, progress after restart, export, delete', async ({
  dataDir,
}) => {
  test.setTimeout(360_000);
  const saveDir = mkdtempSync(join(tmpdir(), 'langapp-export-'));
  let app: ElectronApplication | undefined;
  const open = async (dayOffset: number) => {
    await app?.close();
    app = await launchApp(dataDir, {
      LANGAPP_CLOCK_OFFSET_MS: String(dayOffset * DAY),
      LANGAPP_E2E_SAVE_DIR: saveDir,
    });
    const page = await app.firstWindow();
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 60_000 });
    return page;
  };

  try {
    // Day 0: everything wrong.
    let page = await open(0);
    await skipSetup(page);
    // The 001 level-up rule (five sessions ≥ 80%) applies to levels without chapters: A2.
    await startMixed(page, 'A2');
    await practise(page, false);

    // Two days later (app restarted): the mistakes come back as review items (scenario 2).
    page = await open(2);
    await expect(page.getByRole('heading', { level: 1, name: 'Oefenen' })).toBeVisible();
    await page.getByRole('button', { name: 'Gemengd oefenen' }).click();
    const second = await practise(page, true);
    expect(second.reviews).toBeGreaterThanOrEqual(1);
    expect(second.reviews).toBeLessThanOrEqual(Math.floor(second.total * 0.3));

    // Three more good sessions: the last five (0, 100, 100, 100, 100) average 80% → level-up
    // suggestion (scenario 3); with fewer than five sessions there is none.
    for (let i = 0; i < 3; i++) {
      await expect(page.getByRole('region', { name: 'Klaar voor B1?' })).toHaveCount(0);
      await page.getByRole('button', { name: 'Nieuwe sessie' }).click();
      await practise(page, true);
    }
    const prompt = page.getByRole('region', { name: 'Klaar voor B1?' });
    await expect(prompt).toBeVisible();
    await prompt.getByRole('button', { name: 'Naar B1' }).click();
    await expect(page.getByText('Je niveau is nu B1.')).toBeVisible();

    // A week later, after another restart: everything is still there (scenario 4, SC-005).
    page = await open(7);
    await page
      .getByRole('navigation', { name: 'Hoofdmenu' })
      .getByRole('link', { name: 'Voortgang' })
      .click();
    await expect(page.getByText('Huidig niveau: B1 – Gemiddeld')).toBeVisible();
    const table = page.getByRole('table', { name: 'Scores per sessie' });
    await expect(table.getByRole('row')).toHaveCount(6);
    await expect(table.getByRole('row').nth(1)).toContainText('0%');
    await expect(table.getByRole('row').nth(5)).toContainText('100%');
    await expect(page.getByRole('img', { name: /Totaalscore van 5 sessies/ })).toBeVisible();
    await expect(
      page.getByRole('region', { name: 'Hier gaat het nog vaak mis' }).getByRole('listitem'),
    ).not.toHaveCount(0);

    // Export (scenario 5 / V10): a readable file with all results.
    await page
      .getByRole('navigation', { name: 'Hoofdmenu' })
      .getByRole('link', { name: 'Instellingen' })
      .click();
    await page.getByRole('button', { name: 'Gegevens exporteren' }).click();
    await expect(page.getByText('Je gegevens zijn opgeslagen.')).toBeVisible();
    const [file] = readdirSync(saveDir);
    expect(file).toMatch(/^taal-app-gegevens-\d{4}-\d{2}-\d{2}\.json$/);
    const exported = JSON.parse(readFileSync(join(saveDir, file!), 'utf8')) as {
      formatVersion: number;
      sessions: { status: string }[];
      reviewItems: unknown[];
      profile: { courses: { currentLevel: string }[] };
    };
    expect(exported.formatVersion).toBe(1);
    expect(exported.sessions.filter((s) => s.status === 'completed')).toHaveLength(5);
    expect(exported.reviewItems.length).toBeGreaterThan(0);
    expect(exported.profile.courses[0]!.currentLevel).toBe('B1');

    // Delete everything, with explicit confirmation; progress is empty afterwards.
    await page.getByRole('button', { name: 'Alle gegevens verwijderen' }).click();
    await page.getByRole('textbox', { name: /Typ VERWIJDER/ }).fill('VERWIJDER');
    await page.getByRole('button', { name: 'Definitief verwijderen' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Oefenen' })).toBeVisible();
    await page
      .getByRole('navigation', { name: 'Hoofdmenu' })
      .getByRole('link', { name: 'Voortgang' })
      .click();
    await expect(page.getByText(/Je hebt nog geen oefensessie afgerond in Spaans/)).toBeVisible();
    await expect(page.getByText('Je hebt nog geen niveau gekozen.')).toBeVisible();
  } finally {
    await app?.close();
    rmSync(saveDir, { recursive: true, force: true });
  }
});
