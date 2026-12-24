/** Pure configuration helpers for the local services (no Electron imports, so unit-testable). */
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:net';
import { join } from 'node:path';

/** Asks the OS for a free TCP port on the loopback interface. */
export function findFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const s = createServer();
    s.unref();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const addr = s.address();
      s.close(() =>
        typeof addr === 'object' && addr ? resolve(addr.port) : reject(new Error('no port')),
      );
    });
  });
}

/** Random session token shared by the window and the server (R2). 32 bytes, hex. */
export function createToken(): string {
  return randomBytes(32).toString('hex');
}

/** mongod arguments: loopback only, random port, per-user data folder, password (R3, constitution I). */
export function mongodArgs(opts: { dbPath: string; port: number }): string[] {
  return [
    '--dbpath',
    opts.dbPath,
    '--bind_ip',
    '127.0.0.1',
    '--port',
    String(opts.port),
    '--quiet',
    // Access control: the server creates its own user on first start (security review T125).
    '--auth',
  ];
}

export function serverEnv(opts: {
  port: number;
  token: string;
  mongoPort: number;
  dataDir: string;
  contentDir: string;
  webDir: string;
}): Record<string, string> {
  return {
    LANGAPP_PORT: String(opts.port),
    LANGAPP_TOKEN: opts.token,
    LANGAPP_DB_URI: `mongodb://127.0.0.1:${opts.mongoPort}/langapp`,
    LANGAPP_DATA_DIR: opts.dataDir,
    LANGAPP_DB_CREDENTIALS: join(opts.dataDir, 'db-credentials.json'),
    LANGAPP_CONTENT_DIR: opts.contentDir,
    LANGAPP_WEB_DIR: opts.webDir,
  };
}
