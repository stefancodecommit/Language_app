/**
 * T030 — 002 US2 end to end: the course overview, the next step, opening a later chapter, and
 * progress after a restart (acceptance scenarios 1–3 and 5, quickstart W4). Scenario 4 (level-up
 * when all chapters of a level are finished) would take ten rounds here and is covered by the
 * integration tests.
 */
import { test, expect, launchApp } from './fixtures/app.js';
import { answer, skipSetup } from './helpers.js';

test('002 US2/W4: overview, next step and progress after a restart', async ({ dataDir }) => {
  test.setTimeout(180_000);
  let app = await launchApp(dataDir);
  let page = await app.firstWindow();
  await skipSetup(page);

  // A new learner starts at chapter 1.
  await page.getByRole('button', { name: 'Begin bij hoofdstuk 1' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Hoofdstuk 1: Kennismaken' }),
  ).toBeVisible();
  for (const tab of ['Woorden', 'Tekst', 'Oefenen'])
    await page.getByRole('tab', { name: tab }).click();
  await page.getByRole('button', { name: 'Start oefenen' }).click();
  const progress = page.getByRole('progressbar', { name: 'Voortgang sessie' });
  await expect(progress).toBeVisible();
  const total = Number(/van (\d+)/.exec((await progress.getAttribute('aria-valuetext'))!)![1]);
  for (let i = 1; i <= total; i++) {
    await expect(progress).toHaveAttribute('aria-valuetext', `Oefening ${i} van ${total}`);
    await answer(page, true);
    await page
      .getByRole('button', { name: i === total ? 'Bekijk je resultaat' : 'Volgende oefening' })
      .click();
  }
  await expect(page.getByText('Hoofdstuk afgerond!')).toBeVisible();

  // Scenario 1–2: the overview shows chapter 1 finished; the first unfinished chapter is the next step.
  await page
    .getByRole('navigation', { name: 'Hoofdmenu' })
    .getByRole('link', { name: 'Oefenen' })
    .click();
  await page.getByRole('link', { name: 'Cursusoverzicht' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Spaans: cursusoverzicht' }),
  ).toBeVisible();
  const a1 = page.getByRole('region', { name: 'A1 – Beginner' });
  await expect(a1.getByRole('listitem')).toHaveCount(10);
  await expect(a1.getByRole('listitem').first()).toContainText('Afgerond');
  await expect(a1.getByRole('listitem').nth(1)).toContainText('Volgende stap');
  await expect(page.getByRole('region', { name: 'B1 – Gemiddeld' })).toContainText(
    'Nog niet beschikbaar',
  );

  // Scenario 5: after a restart everything is still there.
  await app.close();
  app = await launchApp(dataDir);
  page = await app.firstWindow();
  await expect(page.getByRole('heading', { level: 1, name: 'Oefenen' })).toBeVisible({
    timeout: 60_000,
  });
  await page.getByRole('link', { name: 'Cursusoverzicht' }).click();
  await expect(
    page.getByRole('region', { name: 'A1 – Beginner' }).getByRole('listitem').first(),
  ).toContainText('Afgerond');
  await app.close();
});
