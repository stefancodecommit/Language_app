/**
 * T116 — everything works without internet (SC-009, quickstart V11): with every connection that
 * leaves this computer blocked, run a full session with speaking, a placement block and an
 * explanation. A model download is tried first, to prove the block is real.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect, launchApp } from './fixtures/app.js';
import { answer, currentItem } from './helpers.js';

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
    await page.getByRole('button', { name: 'Begin bij A1' }).click();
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
