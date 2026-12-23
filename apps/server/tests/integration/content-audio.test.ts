/**
 * Model audio is served read-only from the content folder at /content/<courseId>/audio/... so the
 * UI's <audio> element can play it (it cannot send the API token). The Host check still applies,
 * and nothing outside a course's audio folder is reachable.
 */
import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { fileURLToPath } from 'node:url';
import { createApp } from '../../src/app.js';

const PORT = 41235;
const HOST = `127.0.0.1:${PORT}`;
const contentDir = fileURLToPath(new URL('../fixtures/content', import.meta.url));
const app = createApp({ token: 'a'.repeat(64), port: PORT, contentDir });
const AUDIO = '/content/nl-es/audio/A1/nl-es.A1.l.0001.ogg';

describe('course audio', () => {
  it('serves an audio file as Ogg without a token', async () => {
    const res = await request(app).get(AUDIO).set('Host', HOST);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/^audio\/ogg/);
  });

  it('applies the Host check', async () => {
    expect((await request(app).get(AUDIO).set('Host', 'localhost')).status).toBe(403);
  });

  it('serves nothing outside the audio folders', async () => {
    for (const path of [
      '/content/nl-es/manifest.json',
      '/content/nl-es/A1.json',
      '/content/nl-es/audio/../A1.json',
      '/content/nl-es/audio/%2e%2e/A1.json',
      '/content/..%2fnl-es/A1.json',
    ]) {
      const res = await request(app).get(path).set('Host', HOST);
      expect(res.status, path).toBe(404);
    }
  });
});
