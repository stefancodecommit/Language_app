/**
 * The database requires a password (security review T125): on first start the server creates
 * its own database user with a random password, stored in a file only the learner can read.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MongoClient } from 'mongodb';
import { MongoBinary } from 'mongodb-memory-server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connectDb, disconnectDb, mongoose } from '../../src/db.js';

describe('database access control', () => {
  let mongod: ChildProcess;
  let dbDir: string;
  let dataDir: string;
  let uri: string;
  const credentials = () => join(dataDir, 'db-credentials.json');

  // A real mongod with --auth, started like the desktop app does (the in-memory test helper
  // always adds --noauth).
  beforeAll(async () => {
    dbDir = mkdtempSync(join(tmpdir(), 'langapp-dbauth-db-'));
    dataDir = mkdtempSync(join(tmpdir(), 'langapp-dbauth-data-'));
    const port = 37_200 + Number(process.env.VITEST_POOL_ID ?? 0);
    const binary = await MongoBinary.getPath();
    mongod = spawn(binary, [
      '--dbpath',
      dbDir,
      '--bind_ip',
      '127.0.0.1',
      '--port',
      String(port),
      '--auth',
    ]);
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('mongod did not start')), 60_000);
      mongod.stdout!.on('data', (d: Buffer) => {
        if (d.toString().includes('Waiting for connections')) {
          clearTimeout(timer);
          resolve();
        }
      });
      mongod.once('exit', (code) => reject(new Error(`mongod exited with ${code}`)));
    });
    uri = `mongodb://127.0.0.1:${port}/langapp`;
  }, 90_000);

  afterAll(async () => {
    await disconnectDb();
    mongod.kill('SIGTERM');
    await new Promise((r) => mongod.once('exit', r));
    rmSync(dbDir, { recursive: true, force: true });
    rmSync(dataDir, { recursive: true, force: true });
  });

  it('creates its own user on first start and stores the password privately', async () => {
    await connectDb(uri, { credentialsFile: credentials() });
    await mongoose.connection.db!.collection('probe').insertOne({ ok: 1 });
    expect(existsSync(credentials())).toBe(true);
    if (process.platform !== 'win32') {
      expect(statSync(credentials()).mode & 0o777).toBe(0o600);
    }
    const creds = JSON.parse(readFileSync(credentials(), 'utf8')) as { password: string };
    expect(creds.password).toMatch(/^[0-9a-f]{64}$/);
    await disconnectDb();
  });

  it('connects again with the stored password', async () => {
    await connectDb(uri, { credentialsFile: credentials() });
    expect(await mongoose.connection.db!.collection('probe').countDocuments()).toBe(1);
    await disconnectDb();
  });

  it('refuses a client without the password', async () => {
    const client = await MongoClient.connect(uri, { serverSelectionTimeoutMS: 5000 });
    try {
      await expect(client.db('langapp').collection('probe').findOne()).rejects.toThrow(
        /requires authentication|not authorized|Unauthorized/i,
      );
    } finally {
      await client.close();
    }
  });

  it('gives a clear error when the password file is lost', async () => {
    await expect(
      connectDb(uri, { credentialsFile: join(dataDir, 'no-such-credentials.json') }),
    ).rejects.toThrow(/db-credentials|wachtwoord|credentials/i);
    await disconnectDb();
  });
});
