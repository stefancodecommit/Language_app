/**
 * Typed API client (T042). Sends the session token from the preload bridge and parses every
 * response with the shared Zod schemas, so UI and server cannot drift apart silently.
 */
import { ErrorEnvelope, type ErrorCode } from '@langapp/shared';
import type { z } from 'zod';
import i18n from '../i18n/index.js';

export type Bridge = {
  apiBase: string;
  token: string;
  pickModelFile?: () => Promise<string | null>;
  saveFile?: (name: string, content: string) => Promise<boolean>;
};

declare global {
  interface Window {
    langapp?: Bridge;
  }
}

export class ApiError extends Error {
  constructor(
    public readonly code: ErrorCode | 'network',
    message: string,
    public readonly status: number,
    public readonly details?: Record<string, unknown>,
  ) {
    super(message);
  }
}

export type ApiClient = ReturnType<typeof createApiClient>;

export function createApiClient(opts: { bridge: Bridge; fetchImpl?: typeof fetch }) {
  const fetchImpl = opts.fetchImpl ?? ((...a: Parameters<typeof fetch>) => fetch(...a));

  async function request<T>(
    method: string,
    path: string,
    schema: z.ZodType<T> | null,
    body?: unknown,
  ): Promise<T> {
    let res: Response;
    try {
      res = await fetchImpl(`${opts.bridge.apiBase}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${opts.bridge.token}`,
          ...(body !== undefined && !(body instanceof FormData)
            ? { 'Content-Type': 'application/json' }
            : {}),
        },
        ...(body !== undefined
          ? { body: body instanceof FormData ? body : JSON.stringify(body) }
          : {}),
      });
    } catch {
      throw new ApiError('network', i18n.t('errors.network'), 0);
    }
    if (!res.ok) {
      const parsed = ErrorEnvelope.safeParse(await res.json().catch(() => null));
      if (parsed.success) {
        const e = parsed.data.error;
        throw new ApiError(e.code, e.message, res.status, e.details);
      }
      throw new ApiError('internal', i18n.t('errors.unexpected'), res.status);
    }
    if (res.status === 204 || schema === null) return undefined as T;
    return schema.parse(await res.json());
  }

  /**
   * POST that answers with a server-sent event stream; calls `onEvent` for every `data:` JSON
   * event. Errors before the stream starts throw ApiError like any other request.
   */
  async function stream(
    path: string,
    onEvent: (event: Record<string, unknown>) => void,
    signal?: AbortSignal,
  ): Promise<void> {
    let res: Response;
    try {
      res = await fetchImpl(`${opts.bridge.apiBase}${path}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${opts.bridge.token}`, Accept: 'text/event-stream' },
        ...(signal ? { signal } : {}),
      });
    } catch {
      throw new ApiError('network', i18n.t('errors.network'), 0);
    }
    if (!res.ok || !res.body) {
      const parsed = ErrorEnvelope.safeParse(await res.json().catch(() => null));
      if (parsed.success) {
        const e = parsed.data.error;
        throw new ApiError(e.code, e.message, res.status, e.details);
      }
      throw new ApiError('internal', i18n.t('errors.unexpected'), res.status);
    }
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (value) buffer += value;
      let end: number;
      while ((end = buffer.indexOf('\n\n')) >= 0) {
        const chunk = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        for (const line of chunk.split('\n')) {
          if (line.startsWith('data: '))
            onEvent(JSON.parse(line.slice(6)) as Record<string, unknown>);
        }
      }
      if (done) return;
    }
  }

  return {
    stream,
    get: <T>(path: string, schema: z.ZodType<T>) => request('GET', path, schema),
    post: <T>(path: string, schema: z.ZodType<T> | null, body?: unknown) =>
      request('POST', path, schema, body),
    put: <T>(path: string, schema: z.ZodType<T>, body?: unknown) =>
      request('PUT', path, schema, body),
    patch: <T>(path: string, schema: z.ZodType<T>, body?: unknown) =>
      request('PATCH', path, schema, body),
    delete: (path: string, body?: unknown) => request('DELETE', path, null, body),
    bridge: opts.bridge,
  };
}
