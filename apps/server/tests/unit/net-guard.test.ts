/** The loopback-only guard used by the offline end-to-end test (SC-009, T116). */
import { createServer, type Server } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { installLoopbackOnlyGuard } from '../../src/net-guard.js';

describe('installLoopbackOnlyGuard', () => {
  const blocked: string[] = [];
  let uninstall: () => void;
  let server: Server;
  let port = 0;

  beforeAll(async () => {
    uninstall = installLoopbackOnlyGuard((host) => blocked.push(host));
    server = createServer((s) => s.end('ok'));
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
    port = (server.address() as { port: number }).port;
  });
  afterAll(() => {
    uninstall();
    server.close();
  });

  it('allows connections to 127.0.0.1', async () => {
    const res = await fetch(`http://127.0.0.1:${port}/`).catch((e: Error) => e);
    // The server is not HTTP, but the connection itself was allowed.
    expect(blocked).toEqual([]);
    expect(res).toBeDefined();
  });

  it('refuses and reports any other host, also through fetch and https', async () => {
    await expect(fetch('https://huggingface.co/')).rejects.toThrow();
    await expect(fetch('http://example.com/')).rejects.toThrow();
    expect(blocked).toEqual(expect.arrayContaining(['huggingface.co', 'example.com']));
  });
});
