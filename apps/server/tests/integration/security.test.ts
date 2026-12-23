import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { ErrorEnvelope } from '@langapp/shared';
import { createApp } from '../../src/app.js';

const TOKEN = 'a'.repeat(64);
const PORT = 41234;
const HOST = `127.0.0.1:${PORT}`;
const app = createApp({ token: TOKEN, port: PORT });

describe('local API security (R2, constitution I)', () => {
  it('rejects a request without a token with 401 and the error envelope', async () => {
    const res = await request(app).get('/api/v1/health').set('Host', HOST);
    expect(res.status).toBe(401);
    expect(ErrorEnvelope.parse(res.body).error.code).toBe('unauthorized');
  });

  it('rejects a wrong token with 401', async () => {
    const res = await request(app)
      .get('/api/v1/health')
      .set('Host', HOST)
      .set('Authorization', `Bearer ${'b'.repeat(64)}`);
    expect(res.status).toBe(401);
  });

  it('rejects a non-Bearer authorization header with 401', async () => {
    const res = await request(app)
      .get('/api/v1/health')
      .set('Host', HOST)
      .set('Authorization', TOKEN);
    expect(res.status).toBe(401);
  });

  it.each(['localhost:41234', 'evil.example:41234', '127.0.0.1:9999', '0.0.0.0:41234'])(
    'rejects Host %s with 403, even with the right token',
    async (host) => {
      const res = await request(app)
        .get('/api/v1/health')
        .set('Host', host)
        .set('Authorization', `Bearer ${TOKEN}`);
      expect(res.status).toBe(403);
      expect(ErrorEnvelope.parse(res.body).error.code).toBe('forbidden');
    },
  );

  it('accepts the right token on 127.0.0.1:<port>', async () => {
    const res = await request(app)
      .get('/api/v1/health')
      .set('Host', HOST)
      .set('Authorization', `Bearer ${TOKEN}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
  });

  it('returns not_found in the envelope for an unknown API route', async () => {
    const res = await request(app)
      .get('/api/v1/nope')
      .set('Host', HOST)
      .set('Authorization', `Bearer ${TOKEN}`);
    expect(res.status).toBe(404);
    expect(ErrorEnvelope.parse(res.body).error.code).toBe('not_found');
  });

  it('applies the Host check to the UI files as well (DNS rebinding)', async () => {
    const res = await request(app).get('/').set('Host', 'evil.example:41234');
    expect(res.status).toBe(403);
  });

  it('returns validation_failed for malformed JSON', async () => {
    const res = await request(app)
      .post('/api/v1/health')
      .set('Host', HOST)
      .set('Authorization', `Bearer ${TOKEN}`)
      .set('Content-Type', 'application/json')
      .send('{not json');
    expect(res.status).toBe(400);
    expect(ErrorEnvelope.parse(res.body).error.code).toBe('validation_failed');
  });
});
