import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import { createServer } from 'node:net';
import { createToken, findFreePort, mongodArgs, serverEnv } from '../src/services/config.js';

describe('desktop service configuration (R1–R3)', () => {
  it('finds a free port on 127.0.0.1', async () => {
    const port = await findFreePort();
    expect(port).toBeGreaterThan(1024);
    // The port is really free: we can bind to it.
    await new Promise<void>((resolve, reject) => {
      const s = createServer();
      s.once('error', reject);
      s.listen(port, '127.0.0.1', () => s.close(() => resolve()));
    });
  });

  it('gives two different free ports when asked twice', async () => {
    const [a, b] = await Promise.all([findFreePort(), findFreePort()]);
    expect(a).not.toBe(b);
  });

  it('creates a session token of at least 32 random bytes', () => {
    const t1 = createToken();
    const t2 = createToken();
    expect(t1).toMatch(/^[0-9a-f]{64,}$/);
    expect(t1).not.toBe(t2);
  });

  it('starts mongod on loopback only, on the given port and per-user data folder', () => {
    const args = mongodArgs({ dbPath: '/home/u/.config/taal/db', port: 50123 });
    const at = (flag: string) => args[args.indexOf(flag) + 1];
    expect(at('--bind_ip')).toBe('127.0.0.1');
    expect(at('--port')).toBe('50123');
    expect(at('--dbpath')).toBe('/home/u/.config/taal/db');
    expect(args).not.toContain('--bind_ip_all');
    // Access control: other users and programs on the computer cannot read the data.
    expect(args).toContain('--auth');
  });

  it('passes port, token, DB URI and folders to the server via env', () => {
    const env = serverEnv({
      port: 50124,
      token: 'abc'.repeat(22),
      mongoPort: 50123,
      dataDir: '/d',
      contentDir: '/c',
      webDir: '/w',
    });
    expect(env).toMatchObject({
      LANGAPP_PORT: '50124',
      LANGAPP_TOKEN: 'abc'.repeat(22),
      LANGAPP_DB_URI: 'mongodb://127.0.0.1:50123/langapp',
      LANGAPP_DATA_DIR: '/d',
      LANGAPP_DB_CREDENTIALS: join('/d', 'db-credentials.json'),
      LANGAPP_CONTENT_DIR: '/c',
      LANGAPP_WEB_DIR: '/w',
    });
  });
});
