/** Test helpers: render a route with the real providers and a fake local API. */
import { render } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { vi } from 'vitest';
import { createApiClient, type Bridge } from '../src/api/client.js';
import { ApiProvider } from '../src/api/context.js';
import { AppRoutes } from '../src/App.js';
import '../src/i18n/index.js';

export type Handler = (body: unknown, url: URL) => unknown | Promise<unknown>;
export type Routes = Record<string, Handler>; // key: "GET /models"

export function fakeApi(routes: Routes, bridge: Partial<Bridge> = {}) {
  const calls: { method: string; path: string; body: unknown }[] = [];
  const fetchImpl = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? 'GET';
    const path = url.pathname.replace(/^\/api\/v1/, '');
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : init?.body;
    calls.push({ method, path, body });
    const handler = routes[`${method} ${path}`];
    if (!handler) {
      return new Response(
        JSON.stringify({ error: { code: 'not_found', message: 'Niet gevonden.' } }),
        { status: 404 },
      );
    }
    const result = await handler(body, url);
    return result === undefined
      ? new Response(null, { status: 204 })
      : new Response(JSON.stringify(result), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
  });
  const client = createApiClient({
    bridge: { apiBase: 'http://127.0.0.1:1/api/v1', token: 'test-token', ...bridge },
    fetchImpl: fetchImpl as typeof fetch,
  });
  return { client, calls, fetchImpl };
}

export function renderRoute(path: string, client: ReturnType<typeof fakeApi>['client']) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <ApiProvider client={client}>
        <MemoryRouter initialEntries={[path]}>
          <AppRoutes />
        </MemoryRouter>
      </ApiProvider>
    </QueryClientProvider>,
  );
}
