/**
 * T123 — first run without waiting (SC-001, FR-028, quickstart V14): on a fresh data folder,
 * accept the model download (served slowly by a local fake), leave the setup screen at once, and
 * answer the first Spaans A1 exercise within 2 minutes. Speaking items say speech recognition is
 * not installed yet until the (fake) speech model has arrived, and work in the same session after.
 */
import { createHash } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, expect, launchApp } from './fixtures/app.js';
import { answer, currentItem, startMixedA1 } from './helpers.js';

const MB = 1024 * 1024;
const files = {
  'explain.gguf': Buffer.alloc(2 * MB, 1),
  'speech.bin': Buffer.alloc(2 * MB, 2),
  'speech-small.bin': Buffer.alloc(1 * MB, 3),
};
const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex');

test('first start: download in the background, practise within 2 minutes', async ({ dataDir }) => {
  test.setTimeout(240_000);
  const started = Date.now();
  let releaseSpeech!: () => void;
  const speechReleased = new Promise<void>((r) => (releaseSpeech = r));
  const requests: string[] = [];

  // A slow local "model host": 64 KB every 50 ms; the speech model waits for the test.
  const server: Server = createServer((req, res) => {
    const name = (req.url ?? '/').slice(1) as keyof typeof files;
    requests.push(name);
    const body = files[name];
    if (!body) return void res.writeHead(404).end();
    res.writeHead(200, {
      'Content-Length': body.length,
      'Content-Type': 'application/octet-stream',
    });
    void (async () => {
      if (name === 'speech.bin') await speechReleased;
      for (let at = 0; at < body.length; at += 64 * 1024) {
        res.write(body.subarray(at, at + 64 * 1024));
        await new Promise((r) => setTimeout(r, 50));
      }
      res.end();
    })();
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const configDir = mkdtempSync(join(tmpdir(), 'langapp-models-'));
  const config = join(configDir, 'models.json');
  writeFileSync(
    config,
    JSON.stringify({
      models: [
        {
          id: 'qwen3-4b-instruct-q4km',
          purpose: 'explanations',
          file: 'explain.gguf',
          url: `${base}/explain.gguf`,
          sizeBytes: files['explain.gguf'].length,
          sha256: sha(files['explain.gguf']),
        },
        {
          id: 'whisper-small',
          purpose: 'speech',
          file: 'speech.bin',
          url: `${base}/speech.bin`,
          sizeBytes: files['speech.bin'].length,
          sha256: sha(files['speech.bin']),
        },
        {
          id: 'whisper-base',
          purpose: 'speech',
          file: 'speech-small.bin',
          url: `${base}/speech-small.bin`,
          sizeBytes: files['speech-small.bin'].length,
          sha256: sha(files['speech-small.bin']),
          fallback: true,
        },
      ],
    }),
  );

  // Real feature checks for speech (no fake recogniser): speech becomes available only when
  // the speech model is installed.
  const app = await launchApp(dataDir, { LANGAPP_MODELS_CONFIG: config, LANGAPP_FAKE_SPEECH: '0' });
  try {
    const page = await app.firstWindow();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Spraak en uitleg instellen' }),
    ).toBeVisible({
      timeout: 60_000,
    });
    // Nothing is downloaded before consent.
    expect(requests).toEqual([]);
    await page.getByRole('button', { name: 'Downloaden starten' }).click();
    await expect(page.getByRole('progressbar').first()).toBeVisible();
    // Leave right away; the download continues in the background.
    await page.getByRole('button', { name: 'Verder naar oefenen' }).click();
    await startMixedA1(page);

    const progress = page.getByRole('progressbar', { name: 'Voortgang sessie' });
    await expect(progress).toBeVisible();
    const total = Number(/van (\d+)/.exec((await progress.getAttribute('aria-valuetext'))!)![1]);
    let firstAnswerAt = 0;
    let skippedWhileMissing = false;
    let recordedAfter = false;

    for (let i = 1; i <= total; i++) {
      await expect(progress).toHaveAttribute('aria-valuetext', `Oefening ${i} van ${total}`);
      const item = await currentItem(page);
      if (item.type === 'speak' && !skippedWhileMissing) {
        await expect(page.getByText(/Spraakherkenning is nog niet geïnstalleerd/)).toBeVisible();
        await expect(page.getByRole('button', { name: 'Opname starten' })).toHaveCount(0);
        await page.getByRole('button', { name: 'Oefening overslaan' }).click();
        skippedWhileMissing = true;
        // Now let the speech model arrive, and wait until the app reports it ready.
        releaseSpeech();
        await expect
          .poll(
            () =>
              page.evaluate(async () => {
                const w = window as unknown as { langapp: { apiBase: string; token: string } };
                const r = await fetch(`${w.langapp.apiBase}/profile`, {
                  headers: { Authorization: `Bearer ${w.langapp.token}` },
                });
                return ((await r.json()) as { features: { speech: string } }).features.speech;
              }),
            { timeout: 60_000 },
          )
          .toBe('on');
      } else if (
        item.type === 'speak' &&
        recordedAfter &&
        (await page.getByRole('button', { name: 'Oefening overslaan' }).isVisible())
      ) {
        // The fake model failed on the previous recording, so the app now offers to skip.
        await page.getByRole('button', { name: 'Oefening overslaan' }).click();
      } else if (item.type === 'speak') {
        // Same session: the record button is there now (the screen re-checked).
        await expect(page.getByRole('button', { name: 'Opname starten' })).toBeVisible({
          timeout: 10_000,
        });
        recordedAfter = true;
        await page.getByRole('button', { name: 'Opname starten' }).click();
        await page.getByRole('button', { name: 'Opname stoppen' }).click();
        // The fake speech model cannot really recognise anything; skip instead.
        await expect(page.locator('.feedback-result, [role="alert"]').first()).toBeVisible({
          timeout: 30_000,
        });
        if (!(await page.locator('.feedback-result').isVisible())) {
          await page
            .getByRole('button', { name: /overslaan/ })
            .first()
            .click();
        }
      } else {
        await answer(page, true);
      }
      await expect(page.locator('.feedback-result')).toBeVisible();
      if (!firstAnswerAt) firstAnswerAt = Date.now();
      await page
        .getByRole('button', { name: i === total ? 'Bekijk je resultaat' : 'Volgende oefening' })
        .click();
    }

    // SC-001: the first exercise was answered within 2 minutes of starting the app.
    expect(firstAnswerAt - started).toBeLessThan(120_000);
    expect(skippedWhileMissing).toBe(true);
    expect(recordedAfter).toBe(true);
  } finally {
    releaseSpeech();
    await app.close();
    server.close();
    rmSync(configDir, { recursive: true, force: true });
  }
});
