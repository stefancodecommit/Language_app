import {
  test as base,
  _electron as electron,
  type ElectronApplication,
  type Page,
} from '@playwright/test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

type Fixtures = { app: ElectronApplication; page: Page; dataDir: string };

/** Launches the built app on a data folder; used directly by tests that restart the app. */
export function launchApp(
  dataDir: string,
  extraEnv: Record<string, string> = {},
): Promise<ElectronApplication> {
  return electron.launch({
    args: [resolve('apps/desktop')],
    env: {
      ...process.env,
      LANGAPP_DATA_DIR: dataDir,
      LANGAPP_FAKE_SPEECH: '1',
      LANGAPP_FAKE_LLM: '1',
      // The test window ignores real mouse and keyboard input, so clicks on the desktop cannot
      // interfere with a test (or press "Downloaden starten" for real).
      LANGAPP_TEST_WINDOW: '1',
      LANGAPP_INCLUDE_CONCEPT: '1',
      ...extraEnv,
    },
  });
}

/**
 * Launches the built Electron app with a fresh, temporary data folder and deterministic
 * fakes for speech recognition and the local AI, so end-to-end tests are repeatable.
 */
export const test = base.extend<Fixtures>({
  // eslint-disable-next-line no-empty-pattern
  dataDir: async ({}, use) => {
    const dir = mkdtempSync(join(tmpdir(), 'langapp-e2e-'));
    await use(dir);
    rmSync(dir, { recursive: true, force: true });
  },
  app: async ({ dataDir }, use) => {
    const app = await launchApp(dataDir);
    await use(app);
    await app.close();
  },
  page: async ({ app }, use) => {
    const page = await app.firstWindow();
    await use(page);
  },
});

export { expect } from '@playwright/test';
