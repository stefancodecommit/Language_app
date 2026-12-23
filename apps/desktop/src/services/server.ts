/**
 * Runs the Express server in an Electron utilityProcess (T039), so long AI or speech work never
 * blocks the window. Restarts it if it crashes (at most 3 times per minute).
 */
import { utilityProcess, type UtilityProcess } from 'electron';

export type ServerHandle = { stop: () => void };

function forkOnce(
  entry: string,
  env: Record<string, string>,
  timeoutMs: number,
): Promise<UtilityProcess> {
  return new Promise((resolve, reject) => {
    const child = utilityProcess.fork(entry, [], {
      env: { ...process.env, ...env },
      serviceName: 'langapp-server',
      stdio: 'inherit',
    });
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error('The local server did not start in time.'));
    }, timeoutMs);
    child.on('message', (msg: { type?: string; message?: string }) => {
      if (msg?.type === 'ready') {
        clearTimeout(timer);
        resolve(child);
      } else if (msg?.type === 'fatal') {
        clearTimeout(timer);
        reject(new Error(msg.message ?? 'The local server failed to start.'));
      }
    });
    child.once('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`The local server stopped while starting (code ${code}).`));
    });
  });
}

export async function startServer(opts: {
  entry: string;
  env: Record<string, string>;
  onRestart?: () => void;
  onGiveUp?: (err: Error) => void;
}): Promise<ServerHandle> {
  let stopping = false;
  let restarts: number[] = [];
  let child = await forkOnce(opts.entry, opts.env, 60_000);

  const watch = (c: UtilityProcess) => {
    c.once('exit', async () => {
      if (stopping) return;
      const now = Date.now();
      restarts = restarts.filter((t) => now - t < 60_000);
      if (restarts.length >= 3) {
        opts.onGiveUp?.(new Error('The local server keeps stopping.'));
        return;
      }
      restarts.push(now);
      try {
        child = await forkOnce(opts.entry, opts.env, 60_000);
        watch(child);
        opts.onRestart?.();
      } catch (err) {
        opts.onGiveUp?.(err as Error);
      }
    });
  };
  watch(child);

  return {
    stop: () => {
      stopping = true;
      child.kill();
    },
  };
}
