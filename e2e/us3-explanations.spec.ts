/**
 * T090 — US3 end to end with the fake local AI (LANGAPP_FAKE_LLM=1): acceptance scenarios 1–3,
 * quickstart V7–V8.
 */
import type { Page } from '@playwright/test';
import { test, expect } from './fixtures/app.js';
import { answer, currentItem, skipSetup } from './helpers.js';

const isTyped = (type: string) =>
  type === 'translate' || type === 'text-answer' || type === 'dictation';

async function setExplanations(page: Page, state: 'on' | 'off') {
  const status = await page.evaluate(async (s) => {
    const w = window as unknown as { langapp: { apiBase: string; token: string } };
    const res = await fetch(`${w.langapp.apiBase}/profile`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${w.langapp.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ features: { explanations: s } }),
    });
    return res.status;
  }, state);
  expect(status).toBe(200);
}

test('US3/V7–V8: explain a mistake in Dutch; also-acceptable answers; explanations off', async ({
  page,
}) => {
  await skipSetup(page);
  await page.getByRole('button', { name: 'Begin bij A1' }).click();

  let explained = false;
  let alternative = false;
  let turnedOff = false;

  for (let session = 0; session < 3 && !(explained && alternative && turnedOff); session++) {
    if (session > 0) {
      await setExplanations(page, 'on');
      await page.getByRole('button', { name: 'Nieuwe sessie' }).click();
    }
    const progress = page.getByRole('progressbar', { name: 'Voortgang sessie' });
    await expect(progress).toBeVisible();
    const total = Number(/van (\d+)/.exec((await progress.getAttribute('aria-valuetext'))!)![1]);

    for (let i = 1; i <= total; i++) {
      await expect(progress).toHaveAttribute('aria-valuetext', `Oefening ${i} van ${total}`);
      const item = await currentItem(page);

      if (isTyped(item.type) && !explained) {
        // Scenario 1 / V7: an incorrect answer, explained in Dutch by the local AI.
        await answer(page, { text: 'yo es estudiante' });
        await expect(page.locator('.feedback-result')).toHaveText(/Niet goed|Bijna goed/);
        const started = Date.now();
        await page.getByRole('button', { name: 'Leg uit' }).click();
        const region = page.getByRole('region', { name: 'Uitleg' });
        const live = region.locator('[aria-live="polite"]');
        await expect(live).toHaveAttribute('aria-busy', 'false', { timeout: 10_000 });
        expect(Date.now() - started).toBeLessThan(10_000);
        await expect(live).toContainText('Soort fout:');
        await expect(live).toContainText(item.answers[0]!);
        // The content's own answer stays visible above the AI text.
        await expect(page.getByText('Juiste antwoord:')).toBeVisible();
        await expect(page.getByText(/kan fouten bevatten/)).toBeVisible();
        explained = true;
      } else if (isTyped(item.type) && item.acceptAlso?.length && !alternative) {
        // Scenario 2: a valid alternative is accepted and shown as also acceptable.
        await answer(page, { text: item.acceptAlso[0]! });
        await expect(page.locator('.feedback-result')).toHaveText(/Goed!/);
        await expect(page.getByText('Ook goed:')).toBeVisible();
        alternative = true;
      } else if (isTyped(item.type) && explained && !turnedOff) {
        // Scenario 3 / V8: explanations off → a clear message, the answer is still shown.
        await setExplanations(page, 'off');
        await answer(page, false);
        await expect(page.getByText(/Uitleg bij fouten is nu niet beschikbaar/)).toBeVisible();
        await expect(page.getByRole('button', { name: 'Leg uit' })).toHaveCount(0);
        await expect(page.getByText('Juiste antwoord:')).toBeVisible();
        turnedOff = true;
      } else {
        await answer(page, true);
      }

      const next = page.getByRole('button', {
        name: i === total ? 'Bekijk je resultaat' : 'Volgende oefening',
      });
      await next.click();
    }
    // Practice continued normally to the summary.
    await expect(page.getByText(/^Totaalscore: \d+%$/)).toBeVisible();
  }
  expect({ explained, alternative, turnedOff }).toEqual({
    explained: true,
    alternative: true,
    turnedOff: true,
  });
});
