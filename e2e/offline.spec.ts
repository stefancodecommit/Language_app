/**
 * T116 — everything works without internet (SC-009, quickstart V11): with every connection that
 * leaves this computer blocked, run a full session with speaking, a placement block and an
 * explanation. A model download is tried first, to prove the block is real.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Locator, Page } from '@playwright/test';
import { test, expect, launchApp } from './fixtures/app.js';
import { answer, currentItem, skipSetup, startMixed, startMixedA1 } from './helpers.js';

test('works fully offline: session with speaking, placement block, explanation', async ({
  dataDir,
}) => {
  test.setTimeout(240_000);
  const app = await launchApp(dataDir, { LANGAPP_E2E_BLOCK_NETWORK: '1' });
  const log = join(dataDir, 'blocked-connections.log');
  const blocked = () => (existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n') : []);
  try {
    const page = await app.firstWindow();

    // Control: a model download must fail, and the attempt must be logged.
    await expect(
      page.getByRole('heading', { level: 1, name: 'Spraak en uitleg instellen' }),
    ).toBeVisible({
      timeout: 60_000,
    });
    await page.getByRole('button', { name: 'Downloaden', exact: true }).click();
    await expect(page.getByText(/Downloaden is mislukt/)).toBeVisible({ timeout: 20_000 });
    expect(blocked().join('\n')).toContain('huggingface.co');
    const afterControl = blocked().length;

    await page.getByRole('button', { name: /Nu overslaan|Verder naar oefenen/ }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Oefenen' })).toBeVisible();

    // A full practice session, with speaking and one explanation.
    await startMixedA1(page);
    const progress = page.getByRole('progressbar', { name: 'Voortgang sessie' });
    await expect(progress).toBeVisible();
    const total = Number(/van (\d+)/.exec((await progress.getAttribute('aria-valuetext'))!)![1]);
    let spoke = false;
    let explained = false;
    for (let i = 1; i <= total; i++) {
      await expect(progress).toHaveAttribute('aria-valuetext', `Oefening ${i} van ${total}`);
      const item = await currentItem(page);
      const typed =
        item.type === 'translate' || item.type === 'text-answer' || item.type === 'dictation';
      if (typed && !explained) {
        await answer(page, false);
        await page.getByRole('button', { name: 'Leg uit' }).click();
        await expect(
          page.getByRole('region', { name: 'Uitleg' }).locator('[aria-live]'),
        ).toHaveAttribute('aria-busy', 'false', { timeout: 10_000 });
        await expect(page.getByRole('region', { name: 'Uitleg' })).toContainText(
          'Het juiste antwoord is',
        );
        explained = true;
      } else {
        await answer(page, true);
        if (item.type === 'speak') {
          await expect(page.getByText('De app verstond:')).toBeVisible();
          spoke = true;
        }
      }
      await page
        .getByRole('button', { name: i === total ? 'Bekijk je resultaat' : 'Volgende oefening' })
        .click();
    }
    await expect(page.getByText(/^Totaalscore: \d+%$/)).toBeVisible();
    expect(spoke && explained).toBe(true);

    // One placement block.
    await page
      .getByRole('navigation', { name: 'Hoofdmenu' })
      .getByRole('link', { name: 'Oefenen' })
      .click();
    await page.getByRole('button', { name: 'Niveautest opnieuw doen' }).click();
    for (let i = 0; i < 6; i++) {
      await expect(page.locator('.exercise-card')).toBeVisible();
      await answer(page, true);
      await page.getByRole('button', { name: 'Volgende vraag' }).click();
    }
    await expect(page.locator('.placement-status p').first()).toHaveText(/^Blok 2 /);

    // Nothing else tried to leave the computer.
    expect(blocked().slice(afterControl)).toEqual([]);
  } finally {
    await app.close();
  }
});

test('002: a chapter and mixed practice with words to review work fully offline', async ({
  dataDir,
}) => {
  test.setTimeout(240_000);
  const env = { LANGAPP_E2E_BLOCK_NETWORK: '1' };
  let app = await launchApp(dataDir, env);
  const log = join(dataDir, 'blocked-connections.log');
  const playRound = async (page: Page) => {
    const progress = page.getByRole('progressbar', { name: 'Voortgang sessie' });
    await expect(progress).toBeVisible();
    const total = Number(/van (\d+)/.exec((await progress.getAttribute('aria-valuetext'))!)![1]);
    const types: string[] = [];
    for (let i = 1; i <= total; i++) {
      await expect(progress).toHaveAttribute('aria-valuetext', `Oefening ${i} van ${total}`);
      types.push((await currentItem(page)).type);
      await answer(page, true);
      await page
        .getByRole('button', { name: i === total ? 'Bekijk je resultaat' : 'Volgende oefening' })
        .click();
    }
    return types;
  };
  try {
    let page = await app.firstWindow();
    await skipSetup(page);
    await page.getByRole('button', { name: 'Begin bij hoofdstuk 1' }).click();

    // Every part, with its audio.
    await expect(page.locator('.lesson-blocks')).toBeVisible();
    const plays = async (button: Locator) => {
      const audio = page.waitForResponse((r) => r.url().endsWith('.ogg'));
      await button.click();
      expect((await audio).ok()).toBe(true);
    };
    await plays(page.locator('.lesson-example').getByRole('button').first());
    await page.getByRole('tab', { name: 'Woorden' }).click();
    await plays(page.getByRole('button', { name: 'Uitspraak van hola afspelen' }));
    await page.getByRole('tab', { name: 'Tekst' }).click();
    await plays(page.getByRole('button', { name: 'Tekst afspelen' }));
    await expect(page.getByText('De audio kan niet worden afgespeeld.')).toHaveCount(0);

    await page.getByRole('tab', { name: 'Oefenen' }).click();
    await page.getByRole('button', { name: 'Start oefenen' }).click();
    await playRound(page);
    await expect(page.getByText('Hoofdstuk afgerond!')).toBeVisible();

    // Two days later: mixed practice in which words come back.
    await app.close();
    app = await launchApp(dataDir, { ...env, LANGAPP_CLOCK_OFFSET_MS: String(2 * 86_400_000) });
    page = await app.firstWindow();
    await expect(page.getByRole('link', { name: 'Cursusoverzicht' })).toBeVisible({
      timeout: 60_000,
    });
    await startMixed(page);
    expect(await playRound(page)).toContain('recall');

    // Nothing tried to leave the computer (the test above proves that the log works).
    expect(existsSync(log) ? readFileSync(log, 'utf8') : '').toBe('');
  } finally {
    await app.close();
  }
});
