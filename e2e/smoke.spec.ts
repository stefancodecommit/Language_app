import { test, expect } from './fixtures/app.js';

// Phase 2 checkpoint: the app starts its local services, imports content and shows the
// skippable setup screen on first start (models are not installed in a fresh data folder).
test('first start shows the setup screen, which can be skipped', async ({ page }) => {
  await expect(
    page.getByRole('heading', { level: 1, name: 'Spraak en uitleg instellen' }),
  ).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText(/geen gegevens over jou/i)).toBeVisible();
  await page.getByRole('button', { name: 'Nu overslaan' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Oefenen' })).toBeVisible();
});

test('the page has no Node access and the API needs the token', async ({ page }) => {
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 60_000 });
  const result = await page.evaluate(async () => {
    const w = window as unknown as {
      require?: unknown;
      process?: unknown;
      langapp: { apiBase: string; token: string };
    };
    const noToken = await fetch(`${w.langapp.apiBase}/courses`);
    const withToken = await fetch(`${w.langapp.apiBase}/courses`, {
      headers: { Authorization: `Bearer ${w.langapp.token}` },
    });
    return {
      hasRequire: typeof w.require !== 'undefined',
      hasProcess: typeof w.process !== 'undefined',
      origin: location.origin,
      noToken: noToken.status,
      courses: (await withToken.json()) as { id: string; levels: string[] }[],
    };
  });
  expect(result.hasRequire).toBe(false);
  expect(result.hasProcess).toBe(false);
  expect(result.origin).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
  expect(result.noToken).toBe(401);
  expect(result.courses).toEqual([
    {
      id: 'nl-es',
      name: 'Spaans',
      levels: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'],
      scriptDirection: 'ltr',
    },
  ]);
});
