/**
 * Electron main process (T040): starts MongoDB and the local server, then opens the window.
 * Security: context isolation and sandbox on, no Node in the page, navigation locked to the
 * local server, microphone only for our own page (constitution I, research R1–R2).
 */
import { app, BrowserWindow, dialog, ipcMain, session, shell } from 'electron';
import { existsSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createToken, findFreePort, serverEnv } from './services/config.js';
import { startMongod, type MongodHandle } from './services/mongod.js';
import { startServer, type ServerHandle } from './services/server.js';
import { appPaths } from './paths.js';

const here = fileURLToPath(new URL('.', import.meta.url));
let mongod: MongodHandle | undefined;
let server: ServerHandle | undefined;
let window: BrowserWindow | undefined;
let apiBase = '';
const token = createToken();

// Test runs: keep Chromium's own storage (local storage, caches) in the given data folder, so
// they never touch the learner's real profile.
if (process.env.LANGAPP_DATA_DIR) {
  app.setPath('userData', join(process.env.LANGAPP_DATA_DIR, 'chromium'));
}
// End-to-end runs: the window ignores real mouse and keyboard input, so clicks on the desktop
// cannot interfere with a test (Playwright drives the page directly).
const testWindow = !app.isPackaged && process.env.LANGAPP_TEST_WINDOW === '1';
// Development builds include concept (not yet reviewed) chapters; installed apps never do (002 C5).
if (!app.isPackaged && process.env.LANGAPP_INCLUDE_CONCEPT === undefined) {
  process.env.LANGAPP_INCLUDE_CONCEPT = '1';
}
// Test-only switches never reach the server of an installed app.
if (app.isPackaged) {
  for (const name of [
    'LANGAPP_FAKE_SPEECH',
    'LANGAPP_FAKE_LLM',
    'LANGAPP_CLOCK_OFFSET_MS',
    'LANGAPP_E2E_BLOCK_NETWORK',
    'LANGAPP_MODELS_CONFIG',
    'LANGAPP_INCLUDE_CONCEPT',
  ]) {
    delete process.env[name];
  }
}

// End-to-end runs (LANGAPP_FAKE_SPEECH=1): a synthetic microphone instead of a real one.
// Offline end-to-end runs: Chromium resolves no host name except this computer.
if (!app.isPackaged && process.env.LANGAPP_E2E_BLOCK_NETWORK === '1') {
  app.commandLine.appendSwitch('host-resolver-rules', 'MAP * ~NOTFOUND, EXCLUDE 127.0.0.1');
}
if (!app.isPackaged && process.env.LANGAPP_FAKE_SPEECH === '1') {
  app.commandLine.appendSwitch('use-fake-device-for-media-stream');
  app.commandLine.appendSwitch('use-fake-ui-for-media-stream');
}

if (!app.requestSingleInstanceLock()) {
  // A second copy would fight over the same database.
  app.quit();
}

async function startServices(): Promise<string> {
  const paths = appPaths();
  if (!existsSync(paths.mongod)) {
    throw new Error(
      `MongoDB was not found at ${paths.mongod}. Run "npm run fetch:binaries" first.`,
    );
  }
  const [mongoPort, port] = await Promise.all([findFreePort(), findFreePort()]);
  mongod = await startMongod({
    binary: paths.mongod,
    dbPath: join(paths.dataDir, 'db'),
    port: mongoPort,
  });
  server = await startServer({
    entry: paths.serverEntry,
    env: {
      ...serverEnv({
        port,
        token,
        mongoPort,
        dataDir: paths.dataDir,
        contentDir: paths.content,
        webDir: paths.web,
      }),
      LANGAPP_WHISPER_BIN: paths.whisper,
    },
    onRestart: () => window?.reload(),
    onGiveUp: (err) => dialog.showErrorBox('Taal App', err.message),
  });
  return `http://127.0.0.1:${port}`;
}

function createWindow(origin: string): BrowserWindow {
  const win = new BrowserWindow({
    width: 1100,
    height: 800,
    minWidth: 360,
    title: 'Taal App',
    show: false,
    focusable: !testWindow,
    webPreferences: {
      preload: join(here, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      // A test window in the background must not be throttled.
      backgroundThrottling: !testWindow,
    },
  });
  win.once('ready-to-show', () => {
    if (testWindow) {
      win.setIgnoreMouseEvents(true);
      win.showInactive();
    } else {
      win.show();
    }
  });

  // Stay on our own local server; open nothing else inside the app.
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith(`${origin}/`)) e.preventDefault();
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url);
    return { action: 'deny' };
  });

  void win.loadURL(`${origin}/`);
  return win;
}

// The preload asks for the API location and token; only our own window gets an answer.
ipcMain.on('langapp:config', (event) => {
  event.returnValue =
    event.sender === window?.webContents ? { apiBase: `${apiBase}/api/v1`, token } : null;
});

ipcMain.handle('langapp:pick-model-file', async (event) => {
  if (event.sender !== window?.webContents || !window) return null;
  const result = await dialog.showOpenDialog(window, {
    title: 'Kies een modelbestand',
    properties: ['openFile'],
    filters: [{ name: 'Modellen', extensions: ['gguf', 'bin'] }],
  });
  return result.canceled ? null : (result.filePaths[0] ?? null);
});

// Export (FR-024): the main process asks where to save and writes the file itself.
ipcMain.handle('langapp:save-file', async (event, suggestedName: string, content: string) => {
  if (event.sender !== window?.webContents || !window) return false;
  if (typeof suggestedName !== 'string' || typeof content !== 'string') return false;
  // End-to-end runs cannot click a native dialog: they name a folder to save into instead.
  const e2eDir = testWindow ? process.env.LANGAPP_E2E_SAVE_DIR : undefined;
  if (e2eDir) {
    await writeFile(join(e2eDir, basename(suggestedName)), content, 'utf8');
    return true;
  }
  const result = await dialog.showSaveDialog(window, { defaultPath: basename(suggestedName) });
  if (result.canceled || !result.filePath) return false;
  await writeFile(result.filePath, content, 'utf8');
  return true;
});

app.whenReady().then(async () => {
  try {
    apiBase = await startServices();
  } catch (err) {
    dialog.showErrorBox('Taal App kon niet starten', (err as Error).message);
    app.quit();
    return;
  }
  const origin = apiBase;
  // Microphone (speaking exercises) only for our own page; deny everything else.
  session.defaultSession.setPermissionRequestHandler((wc, permission, callback, details) => {
    callback(
      permission === 'media' &&
        details.requestingUrl.startsWith(`${origin}/`) &&
        wc === window?.webContents,
    );
  });
  session.defaultSession.setPermissionCheckHandler(
    (_wc, permission, requestingOrigin) => permission === 'media' && requestingOrigin === origin,
  );
  window = createWindow(origin);
});

let quitting = false;
app.on('before-quit', (e) => {
  if (quitting) return;
  quitting = true;
  e.preventDefault();
  server?.stop();
  void (mongod?.stop() ?? Promise.resolve()).finally(() => app.exit(0));
});

app.on('window-all-closed', () => app.quit());
