/** Starts and stops the bundled mongod (T038). Loopback only; see config.mongodArgs. */
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { connect } from 'node:net';
import { mongodArgs } from './config.js';

function canConnect(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect({ host: '127.0.0.1', port });
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('error', () => resolve(false));
  });
}

export type MongodHandle = { port: number; stop: () => Promise<void> };

export async function startMongod(opts: {
  binary: string;
  dbPath: string;
  port: number;
  timeoutMs?: number;
}): Promise<MongodHandle> {
  mkdirSync(opts.dbPath, { recursive: true });
  const child: ChildProcess = spawn(opts.binary, mongodArgs(opts), {
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  let exited: number | null = null;
  let stderr = '';
  child.stderr?.on('data', (d: Buffer) => (stderr += d.toString()));
  child.once('exit', (code) => (exited = code ?? -1));
  child.once('error', () => (exited = -1));

  // Health check: wait until mongod accepts connections.
  const deadline = Date.now() + (opts.timeoutMs ?? 30_000);
  while (!(await canConnect(opts.port))) {
    if (exited !== null)
      throw new Error(`mongod stopped while starting (code ${exited}). ${stderr.slice(-500)}`);
    if (Date.now() > deadline) {
      child.kill('SIGKILL');
      throw new Error('mongod did not start in time');
    }
    await new Promise((r) => setTimeout(r, 200));
  }

  return {
    port: opts.port,
    stop: () =>
      new Promise<void>((resolve) => {
        if (exited !== null) return resolve();
        const force = setTimeout(() => child.kill('SIGKILL'), 10_000);
        child.once('exit', () => {
          clearTimeout(force);
          resolve();
        });
        child.kill('SIGTERM'); // clean shutdown
      }),
  };
}
