import { defineConfig } from '@playwright/test';

// End-to-end tests drive the built Electron app (T010). See e2e/fixtures/app.ts.
export default defineConfig({
  testDir: './e2e',
  timeout: 120_000,
  fullyParallel: false,
  workers: 1,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: { trace: 'retain-on-failure' },
});
