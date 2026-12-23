/** Builds the full API app for integration tests and a supertest agent with token and Host set. */
import request from 'supertest';
import type { Express } from 'express';
import { createApp } from '../../src/app.js';
import { apiRouters, type ApiDeps } from '../../src/routes/index.js';

export const TEST_TOKEN = 't'.repeat(64);
export const TEST_PORT = 45678;

export function testApp(deps: Partial<ApiDeps> = {}): Express {
  return createApp({ token: TEST_TOKEN, port: TEST_PORT, routers: apiRouters(deps) });
}

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';

/** `api(app).get('/profile')` → request to /api/v1/profile with auth and Host headers. */
export function api(app: Express) {
  const call = (method: Method) => (path: string) => {
    const agent = request(app);
    return agent[method](`/api/v1${path}`)
      .set('Host', `127.0.0.1:${TEST_PORT}`)
      .set('Authorization', `Bearer ${TEST_TOKEN}`);
  };
  return {
    get: call('get'),
    post: call('post'),
    put: call('put'),
    patch: call('patch'),
    delete: call('delete'),
  };
}
